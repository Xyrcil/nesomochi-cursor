using System;
using System.IO;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media;
using Microsoft.Web.WebView2.Core;
using static Fuwa.UiText;
using Message=System.Collections.Generic.Dictionary<string,object>;

namespace Fuwa {
    // Only the selected placement can change. Reject strings, booleans,
    // non-finite values and coordinates outside the usable display rectangle.
    static class Placement {
        public static bool Target(string name)=>name=="pet" || name=="keyboard" || name=="pad";
        static bool Coordinate(Message data,string key,out double n) {
            n=0;
            if(!data.TryGetValue(key,out var value) || !(value is int || value is double ||
                    value is decimal || value is long))return false;
            n=Convert.ToDouble(value);
            return n>=0 && n<=1;
        }
        public static bool TryRead(Message data,string target,out Message patch) {
            patch=null;
            if(!Target(target) || !data.TryGetValue("type",out var type))return false;
            if(type as string=="cancel")return true;
            if(type as string!="placed" || !data.TryGetValue("target",out var name) ||
                name as string!=target || !Coordinate(data,"x",out double x) ||
                !Coordinate(data,"y",out double y))return false;
            var point=new Message {{"x",x},{"y",y}};
            patch=new Message {{target+"Placement",point}};
            if(target=="pet")patch["follow"]=patch["game"]=false;
            else point["fixed"]=true;
            return true;
        }
        public static void Check() {
            void Require(bool value) {
                if(!value)throw new InvalidOperationException(L("位置检查失败。","Placement check failed."));
            }
            var m=new Message {{"type","placed"},{"target","pet"},{"x",0},{"y",1},{"typing",true}};
            Require(TryRead(m,"pet",out var pet) && pet.Count==3 && !(bool)pet["follow"] &&
                !(bool)pet["game"] && ((Message)pet["petPlacement"]).Count==2);
            Require(!TryRead(m,"pad",out _) && !TryRead(m,"other",out _));
            m["target"]="pad";
            m["x"]=0.25m;
            Require(TryRead(m,"pad",out var pad) && pad.Count==1 && (bool)((Message)pad["padPlacement"])["fixed"]);
            foreach(var invalid in new object[]{-1,1.01,"0.5",true,null,double.NaN,double.PositiveInfinity}) {
                m["x"]=invalid;
                Require(!TryRead(m,"pad",out _));
            }
            Require(TryRead(new Message {{"type","cancel"}},"keyboard",out var cancel) && cancel==null);
        }
    }

    // Each edit owns a new page and a single terminal result. The normal
    // overlay retains all its nonactivating, click-through styles throughout.
    sealed class DesktopEditor : IDisposable {
        readonly LocalPage page=new LocalPage("overlay.html",true,true);
        readonly TaskCompletionSource<Message> done=new TaskCompletionSource<Message>(
            TaskCreationOptions.RunContinuationsAsynchronously);
        readonly string target;
        Window window;
        bool ready;
        public bool LostFocus {get;private set;}
        public DesktopEditor(string target) {this.target=target;}
        public void Cancel(bool lostFocus=false) {
            if(done.TrySetResult(null))LostFocus=lostFocus;
        }
        public void SourceDeactivated() {
            if(!ready)Cancel(true);
        }
        void Receive(string raw) {
            if(!ready || done.Task.IsCompleted)return;
            try {
                if(!Placement.TryRead(Settings.Object(raw),target,out var patch))
                    throw new InvalidDataException(L("位置无效。","The position is invalid."));
                done.TrySetResult(patch);
            } catch(Exception e){done.TrySetException(e);}
        }
        async Task Load(CoreWebView2Environment environment,string raw) {
            try {
                await page.Open(environment,e=>done.TrySetException(new InvalidOperationException(e)),Receive);
                if(done.Task.IsCompleted)return;
                var start="desktopEditStart("+Settings.Argument(raw)+","+Settings.Argument(target)+","+
                    Settings.Argument(Chinese?"zh-CN":"en")+")";
                if(await page.Run(start)!="true")throw new InvalidOperationException(
                    L("无法显示定位预览。","The positioning preview could not start."));
            } catch(Exception e){done.TrySetException(e);}
        }
        IntPtr ScreenChanged(IntPtr h,int msg,IntPtr w,IntPtr l,ref bool handled) {
            if(msg==0x7e || msg==0x2e0)Cancel(); // WM_DISPLAYCHANGE, WM_DPICHANGED
            return IntPtr.Zero;
        }
        public async Task<Message> Show(CoreWebView2Environment environment,string raw,Window main,Pointer.Sample screen) {
            if(done.Task.IsCompleted)return await done.Task;
            window=new Window {
                Title=L("在桌面上调整","Position on desktop"),Content=page.Element,
                WindowStyle=WindowStyle.None,ResizeMode=ResizeMode.NoResize,AllowsTransparency=true,
                ShowInTaskbar=false,ShowActivated=false,WindowStartupLocation=WindowStartupLocation.Manual,
                Width=screen.LogicalWidth,Height=screen.LogicalHeight,Opacity=0,
                Background=Brushes.Transparent
            };
            window.Closed+=delegate {window=null;Cancel();};
            window.Deactivated+=delegate {Cancel(true);};
            window.PreviewKeyDown+=(_,e)=>{if(e.Key==Key.Escape){e.Handled=true;Cancel();}};
            // Load invisibly. Keep the main window available until the local
            // page has actually painted its controls and can accept input.
            window.Show();
            var handle=new WindowInteropHelper(window).Handle;
            Pointer.PositionEditor(handle,screen);
            window.UpdateLayout();
            HwndSource.FromHwnd(handle).AddHook(ScreenChanged);
            using(var timeout=new CancellationTokenSource()) {
                var limit=Task.Delay(30000,timeout.Token);
                var first=await Task.WhenAny(Load(environment,raw),done.Task,limit);
                timeout.Cancel();
                if(first==limit)throw new TimeoutException(L("定位预览启动超时。","The positioning preview timed out."));
            }
            if(done.Task.IsCompleted)return await done.Task;
            bool active=window.IsActive || main.IsActive || Pointer.DashboardActive(new WindowInteropHelper(main).Handle);
            if(!active || !Pointer.EditorFits(handle,screen)) {
                Cancel(!active);
                return await done.Task;
            }
            window.LocationChanged+=delegate {if(!Pointer.EditorFits(handle,screen))Cancel();};
            window.SizeChanged+=delegate {if(!Pointer.EditorFits(handle,screen))Cancel();};
            // During the first compositor frame, fully transparent pixels of
            // a layered window would otherwise pass clicks to other apps.
            window.Background=new SolidColorBrush(Color.FromArgb(1,0,0,0));
            ready=true;
            window.Topmost=true;
            window.Opacity=1;
            if(!window.Activate() && !window.IsActive)Cancel(true);
            if(!done.Task.IsCompleted) {
                main.Hide();
                page.Element.Focus();
            }
            return await done.Task;
        }
        // Exercise the same editor and its one-way settings patch in the
        // existing hidden test surface without opening an interactive window.
        public async Task<Message> Check(CoreWebView2Environment environment,string raw,Grid host) {
            page.Element.Width=900;
            page.Element.Height=620;
            host.Children.Add(page.Element);
            try {
                host.UpdateLayout();
                await Load(environment,raw);
                if(done.Task.IsCompleted)return await done.Task;
                ready=true;
                string result=await page.Run("(()=>{const p=document.getElementById('positionToken'),top=p.style.top;"+
                    "window.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowUp'}));"+
                    "if(!p.style.left || !top || p.style.top===top)return false;"+
                    "document.getElementById('positionSave').click();return true})()");
                if(result!="true")throw new InvalidOperationException(L("定位微调检查失败。","Position nudge failed."));
                if(await Task.WhenAny(done.Task,Task.Delay(12000))!=done.Task)
                    throw new TimeoutException(L("未收到定位消息。","No placement message received."));
                return await done.Task;
            } finally {host.Children.Remove(page.Element);}
        }
        public void Dispose() {
            Cancel();
            try {window?.Close();}
            finally {page.Dispose();}
        }
    }
}
