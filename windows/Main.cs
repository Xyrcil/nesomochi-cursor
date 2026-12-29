using System;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Reflection;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Threading;
using Microsoft.Web.WebView2.Core;
using Forms=System.Windows.Forms;
using static Fuwa.UiText;
using Message=System.Collections.Generic.Dictionary<string,object>;

[assembly: AssemblyTitle("NesoMochi Cursor")]
[assembly: AssemblyProduct("NesoMochi Cursor")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]
[assembly: AssemblyInformationalVersion("1.0.0-beta")]

namespace Fuwa {
    sealed class Overlay : Window {
        readonly LocalPage web=new LocalPage("overlay.html",true);
        readonly Grid host=new Grid();
        readonly Stopwatch clock=Stopwatch.StartNew();
        readonly DispatcherTimer startup=new DispatcherTimer();
        readonly Cadence cadence=new Cadence();
        FrameClock frames;
        readonly SemaphoreSlim changes=new SemaphoreSlim(1,1);
        readonly Gamepad gamepad=new Gamepad();
        readonly Keycaps keycaps=new Keycaps();
        readonly Func<string> snapshot;
        readonly Options options;
        readonly string profile,saved;
        object Capabilities()=>new {platform="windows",locale=SystemLocale,typing=true,keycaps=true,desktopEdit=true,
            fullscreen=true,gamepad=true,hideArrow=false,desktopPause=true,paused=paused};
        CoreWebView2Environment environment;
        Forms.NotifyIcon tray;
        Pointer pointer;
        Window main;
        LocalPage dashboard;
        DesktopEditor editor;
        TaskCompletionSource<bool> testReady, testSaved;
        TaskCompletionSource<string> testEdit;
        Settings settings;
        string[][] choices;
        const int PanelSide=472;
        bool paused, busy, stopping, menuOpen, reset=true, uiReady, fullscreen;
        bool expanded, surfaceDirty;
        int avoid, revision;
        IntPtr dashboardHandle;
        bool sendingPad, padPending;
        long nextHint, nextScreen, nextPulse;
        double[] currentPad;
        string padJson="null";
        Pointer.Sample previous;

        public Overlay(Options options,string profile,string saved) {
            this.saved=saved;
            this.options=options;
            this.profile=profile;
            snapshot=()=>pointer.CurrentKeycaps(dashboardHandle);
            Title="NesoMochi Cursor";
            WindowStyle=WindowStyle.None;
            ResizeMode=ResizeMode.NoResize;
            AllowsTransparency=true;
            ShowInTaskbar=false;
            ShowActivated=false;
            Topmost=!options.Test;
            Focusable=false;
            IsHitTestVisible=false;
            Background=Brushes.Transparent;
            Opacity=0;
            Width=Height=PanelSide;
            Left=Top=0;
            host.Children.Add(web.Element);
            Content=host;
            SourceInitialized+=delegate {pointer=new Pointer(new WindowInteropHelper(this).Handle);};
            DpiChanged+=delegate {if(expanded)surfaceDirty=true;};
            Loaded+=Initialize;
            Closing+=delegate {
                stopping=true;
                editor?.Cancel();
                startup.Stop();
                frames?.Dispose();
                if(tray!=null) {tray.Visible=false;tray.ContextMenuStrip?.Dispose();tray.Dispose();}
                pointer?.Dispose();
                dashboard?.Dispose();
                web.Dispose();
            };
        }

        async void Initialize(object sender, RoutedEventArgs args) {
            try {
                // A cold software-rendered VM checks every model plus the hidden UI.
                startup.Interval=TimeSpan.FromSeconds(options.Test?180:40);
                startup.Tick+=Timeout;
                startup.Start();
                // Keep WebGL on D3D11 WARP. In a Windows 11 VM, GPU page
                // compositing lost the context during texture upload.
                var flags=new CoreWebView2EnvironmentOptions(
                    options.Software?"--use-angle=warp --disable-gpu-compositing":null);
                environment=await CoreWebView2Environment.CreateAsync(null,profile,flags);
                if(stopping)return;
                await web.Open(environment,Fail);
                if(stopping)return;
                pointer.CheckWindow();
                if(await Evaluate("!!Fuwa.plush.init()")!="true"){
                    Finish(2,L("需要 WebGL 2。请退出后尝试 Software3D.cmd，或检查显卡驱动和 WebView2。","This app needs WebGL 2. Quit and try Software3D.cmd, or check your graphics driver and WebView2."));
                    return;
                }
                choices=Settings.Json.Deserialize<string[][]>(await web.Run("desktopChoices()"));
                if(choices==null || choices.Length==0 || Array.Exists(choices,row=>row==null ||
                    row.Length!=3 || Array.Exists(row,string.IsNullOrWhiteSpace)))
                    throw new Exception(L("角色名单不完整。请检查是否已解压所有文件。","The character list is incomplete. Check that you extracted all the files."));
                if(options.Test) {
                    await Check();
                    return;
                }
                if(options.Patch.TryGetValue("character",out var id) && !Array.Exists(choices,c=>c[0]==(string)id))
                    throw new ArgumentException(L("角色 ID 不存在，请检查 --character。","Unknown character ID. Check the value of --character."));
                bool persisted=await Configure(saved,options.Patch,options.Patch.Count!=0);
                if(stopping)return;
                startup.Stop();
                startup.Tick-=Timeout;
                tray=new Forms.NotifyIcon {Icon=System.Drawing.Icon.ExtractAssociatedIcon(
                    Assembly.GetExecutingAssembly().Location),Text=Title};
                tray.DoubleClick+=delegate {Pause();};
                Menu();
                tray.Visible=true;
                frames=new FrameClock(clock,Dispatcher,Frame);
                pointer.Activity=WakeInput;
                Listen();
                ResumeFrames();
                if(!persisted)Warn(L("设置仅在本次运行中生效。请检查本地应用数据目录能否写入。","These settings apply only to this session. Check that the local app data folder is writable."));
                if(!options.Background)OpenMain();
            } catch(WebView2RuntimeNotFoundException) {
                Fail(L("缺少 Microsoft Edge WebView2 Runtime。请先安装微软的 x64 Evergreen Runtime。","Microsoft Edge WebView2 Runtime is missing. Install the x64 Evergreen Runtime from Microsoft."));
            } catch(Exception e){Fail(e.Message);}
        }
        void Timeout(object sender,EventArgs e){Fail(L("等待 WebView2 渲染或主界面初始化超时。","WebView2 timed out while starting the renderer or the main window."));}
        async Task<string> Evaluate(string javascript) {
            string raw=await web.Run("(()=>{try{return String("+javascript+
                ")}catch(e){return 'ERROR '+e.message}})()");
            if(raw==null || raw=="null")throw new Exception(L("WebView2 没有返回绘制结果。","WebView2 did not return a rendering result."));
            var result=Settings.Json.Deserialize<string>(raw);
            if(result.StartsWith("ERROR "))throw new Exception(L("人偶绘制失败。","Could not render the companion.")+"\n"+result.Substring(6));
            return result;
        }

        // The overlay normalizes each complete update. Serialize saves so a
        // tray patch cannot overwrite bindings from a pending UI change.
        async Task<bool> Configure(string input,object patch,bool save) {
            await changes.WaitAsync();
            try {
                if(stopping)return false;
                revision++;
                frames?.Stop();
                string normalized=await web.Run("desktopConfigure("+Settings.Argument(input??settings?.Raw)+
                    ","+Settings.Argument(patch)+")");
                if(stopping)return false;
                var next=new Settings(normalized,choices);
                var old=settings;
                settings=next;
                UseLanguage(next.Language);
                // desktopConfigure resets the rig for model and layout changes.
                // Changing just the frame cap must not reset the current motion.
                cadence.SetTarget(next.Fps,previous.hz);
                nextScreen=nextPulse=0;
                if(old!=null && (old.WatchKeycaps!=next.WatchKeycaps || old.Character!=next.Character || old.Follow!=next.Follow ||
                    old.Game!=next.Game || old.Device!=next.Device || old.TrainActive!=next.TrainActive))ClearKeycaps();
                if(expanded && !next.TrainActive)SetSurface(previous,false);
                if(tray!=null) {
                    Listen();
                    if(paused || !next.WatchPad)DisconnectPad();
                    if(old.Character!=next.Character || old.Size!=next.Size || old.Reduced!=next.Reduced ||
                        old.Language!=next.Language || old.Keycaps!=next.Keycaps || old.Follow!=next.Follow ||
                        old.Game!=next.Game)Menu();
                }
                if(save && !options.Test) {
                    try {next.Write();}
                    catch(IOException){return false;}
                    catch(UnauthorizedAccessException){return false;}
                }
                return true;
            } finally {changes.Release();ResumeFrames();}
        }
        async void Patch(object change) {
            try {
                bool ok=await Configure(null,change,true);
                if(uiReady)await SyncMain(dashboard);
                if(!ok)Warn(L("无法写入设置文件，本次更改只在退出前有效。","Could not save your settings. Changes apply only to this session."));
            } catch(Exception e){Fail(e.Message);}
        }

        async void OpenMain() {
            if(editor!=null) {editor.Cancel();return;}
            if(main!=null) {
                if(main.WindowState==WindowState.Minimized)main.WindowState=WindowState.Normal;
                main.Activate();
                return;
            }
            var page=dashboard=new LocalPage("index.html",false);
            var window=main=new Window {
                Title=Title,Width=1100,Height=760,MinWidth=720,MinHeight=530,
                WindowStartupLocation=WindowStartupLocation.CenterScreen, Content=page.Element
            };
            window.Closed+=delegate {
                editor?.Cancel();
                dashboardHandle=IntPtr.Zero;
                main=null;
                dashboard=null;
                uiReady=false;
                Listen();
                page.Dispose();
            };
            window.StateChanged+=delegate {if(window.WindowState!=WindowState.Minimized)PushPad();};
            window.Activated+=delegate {Listen(); ClearKeycaps();};
            window.Deactivated+=delegate {editor?.SourceDeactivated();Listen();};
            window.Show();
            dashboardHandle=new WindowInteropHelper(window).Handle;
            try {
                await page.Open(environment,Fail,raw=>Receive(page,raw));
                if(!page.Closed && await page.Run("typeof window.fuwaDesktopLoad==='function'")!="true")
                    throw new Exception(L("主界面脚本未完整载入，请检查解压后的文件。","The main window scripts did not load. Check that you extracted all the files."));
                if(!page.Closed && window.IsActive)page.Element.Focus();
            } catch(Exception e) {
                if(page.Closed || stopping)return;
                window.Close();
                Warn(L("无法打开主界面。\n","Could not open the main window.\n")+e.Message);
            }
        }
        async Task SyncMain(LocalPage page) {
            if(page==null || page.Closed)return;
            await page.Deliver("window.fuwaDesktopLoad("+Settings.Argument(settings.Raw)+","+
                Settings.Argument(Capabilities())+");window.fuwaDesktopPad("+padJson+")");
        }
        async void Receive(LocalPage page,string raw) {
            if(page!=dashboard || stopping || editor!=null)return;
            Message data;
            try {data=Settings.Object(raw);}
            catch(ArgumentException){return;}
            catch(InvalidDataException){return;}
            catch(InvalidOperationException){return;}
            if(!data.TryGetValue("type",out var kind))return;
            try {
                if(kind as string=="ready" && !uiReady) {
                    await SyncMain(page);
                    if(page!=dashboard)return;
                    uiReady=true;
                    testReady?.TrySetResult(true);
                } else if(kind as string=="save" && uiReady && data.TryGetValue("settings",out var value)
                        && value is Message) {
                    bool ok=await Configure(Settings.Json.Serialize(value),null,true);
                    if(page==dashboard)await page.Deliver("window.fuwaDesktopStatus("+(ok?"true":"false")+")");
                    testSaved?.TrySetResult(ok);
                } else if(kind as string=="togglePause" && uiReady && !options.Test) {
                    Pause();
                } else if(kind as string=="edit" && uiReady) {
                    data.TryGetValue("target",out var target);
                    if(options.Test) {testEdit?.TrySetResult(target as string);return;}
                    if(!Placement.Target(target as string) ||
                        main==null || (!main.IsActive && !Pointer.DashboardActive(dashboardHandle))) {
                        await page.Deliver("window.fuwaDesktopEditEnded('error')");
                        return;
                    }
                    await EditPosition(page,(string)target);
                }
            } catch(Exception e) {
                if(page.Closed || stopping)return;
                Fail(e.Message);
            }
        }

        async Task EditPosition(LocalPage page,string target) {
            string result="cancel";
            var source=main;
            DesktopEditor session=null;
            try {
                string original;
                Message patch;
                using(session=editor=new DesktopEditor(target)) {
                    revision++;
                    frames.Stop();
                    Opacity=0;
                    Listen();
                    ClearKeycaps();
                    DisconnectPad();
                    page.Element.IsEnabled=false;
                    var screen=pointer.EditScreen();
                    // Finish a settings save that preceded the edit request.
                    await changes.WaitAsync();
                    changes.Release();
                    // Leave the WebView message callback before opening a
                    // second surface and changing activation.
                    await Dispatcher.Yield();
                    if(stopping || page!=dashboard)return;
                    original=settings.Raw;
                    patch=await session.Show(environment,original,source,screen);
                }
                if(patch!=null && !stopping && page==dashboard) {
                    if(await Configure(null,patch,true))result="saved";
                    else {
                        await Configure(original,null,false);
                        result="error";
                    }
                }
            } catch(Exception) {
                result="error";
            } finally {
                editor=null;
                if(!stopping) {
                    try {
                        if(page==dashboard)page.Element.IsEnabled=true;
                        if(page==dashboard && !source.IsVisible) {
                            bool activate=session?.LostFocus!=true;
                            source.ShowActivated=activate;
                            source.Show();
                            if(activate)source.Activate();
                        }
                    } finally {
                        pointer.Clear();
                        pointer.CheckWindow();
                        reset=true;
                        nextHint=nextPulse=nextScreen=0;
                        Listen();
                        ResumeFrames();
                    }
                }
            }
            if(stopping || page!=dashboard)return;
            await SyncMain(page);
            await page.Deliver("window.fuwaDesktopEditEnded("+Settings.Argument(result)+")");
        }

        async Task CheckLanguage(LocalPage page) {
            string lang=Settings.Json.Deserialize<string>(await page.Run("document.documentElement.lang"));
            if(lang!=(Chinese?"zh-CN":"en"))
                throw new Exception(L("托盘与主界面的语言不一致。","The tray and the main window use different languages."));
        }
        async Task Check() {
            pointer.CheckInput();
            Gamepad.CheckMapping();
            Placement.Check();
            Keycaps.Check(Settings.Json.Deserialize<string[]>(await web.Run("Fuwa.keyboard.keys.map(k=>k.code)")));
            Cadence.Check();
            var tick=new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
            using(var timer=new FrameClock(clock,Dispatcher,()=>tick.TrySetResult(true))) {
                timer.At(clock.Elapsed.TotalMilliseconds+10000);
                timer.Stop();
                timer.At(clock.Elapsed.TotalMilliseconds+8);
                if(await Task.WhenAny(tick.Task,Task.Delay(4000))!=tick.Task)
                    throw new Exception(L("绘制定时器没有唤醒。","The frame timer did not wake the dispatcher."));
            }
            await Configure(null,null,false);
            if(settings.Typing || settings.Keycaps || settings.WatchKeycaps || settings.Game || settings.Fullscreen || settings.TrainActive || settings.Size!=92
                || !settings.WatchPad || settings.Device!="pad" || settings.WatchTyping || settings.Fps!=0
                || settings.Language!="auto" || Chinese!=IsChinese("auto",SystemLocale))
                throw new Exception(L("桌面默认设置检查失败。","Unexpected desktop defaults"));
            string probeFrame=await web.Run("drawSample(1,550,400,1100,800,0,0,"+settings.CharacterJson+
                ",92,0,1,0,false,false,null,"+PanelSide+","+PanelSide+")");
            ParseFrame(probeFrame,false,out _,out _,out _);
            string text=await Evaluate("checkRenderer()");
            if(!text.StartsWith("3D ready")) {Finish(2,text);return;}
            // Host the second page in this same transparent test surface. No
            // tray, foreground window, raw device, XInput call or real config.
            testReady=new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
            var page=dashboard=new LocalPage("index.html",true);
            page.Element.Width=1100;
            page.Element.Height=760;
            host.Children.Add(page.Element);
            host.UpdateLayout();
            await page.Open(environment,Fail,raw=>Receive(page,raw));
            await testReady.Task;
            string ui=Settings.Json.Deserialize<string>(await page.Run("window.fuwaDesktopCheck()"));
            if(ui==null || !ui.StartsWith("Fuwa UI ready"))throw new Exception(L("主界面检查失败。","Main UI check failed: ")+ui);
            var initial=settings.Raw;
            await CheckLanguage(page);
            await Configure(initial,new {language=Chinese?"en":"zh-CN"},false);
            await SyncMain(page);
            await CheckLanguage(page);
            testSaved=new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
            var sample=Settings.Object(settings.Raw);
            sample["size"]=117;
            sample["fps"]=144;
            sample["language"]="en";
            sample["typing"]=sample["keycaps"]=sample["game"]=sample["fullscreen"]=true;
            sample["detectPad"]=false;
            sample["device"]="pad";
            ((Message)sample["expressions"])["idle"]="wink";
            string probe=Settings.Json.Serialize(new {type="save",settings=sample});
            await page.Deliver("window.chrome.webview.postMessage("+Settings.Argument(probe)+")");
            if(!await testSaved.Task || settings.Size!=117 || settings.Fps!=144 || !settings.Typing || !settings.Game || !settings.Fullscreen
                || !settings.WatchPad || settings.WatchTyping || settings.WatchKeycaps
                || settings.Language!="en" || Chinese || CharacterName(choices[0])!=choices[0][2])
                throw new Exception(L("主界面与桌面层之间的设置传递失败。","Settings bridge failed"));
            await Configure(null,new {size=128,character=choices[choices.Length-1][0],language="zh-CN"},false);
            if(settings.Size!=128 || settings.Character!=choices[choices.Length-1][0] || !settings.Game
                || settings.Language!="zh-CN" || !Chinese || CharacterName(choices[0])!=choices[0][1]
                || (string)((Message)Settings.Object(settings.Raw)["expressions"])["idle"]!="wink")
                throw new Exception(L("托盘设置检查失败。","Tray patch failed"));
            await Configure(null,new {device="keyboard",detectPad=true},false);
            if(settings.WatchPad || !settings.WatchTyping || !settings.WatchKeycaps)
                throw new Exception(L("键盘预览输入检查失败。","Keyboard preview routing failed."));
            // Only a synthetic chord enters the hidden renderer. No device is
            // registered and no OS key state is requested in this branch.
            var preview=await web.Run("drawSample(2,550,400,1100,800,0,0,"+settings.CharacterJson+
                ",128,0,1,0,null,false,null,"+PanelSide+","+PanelSide+");[...drawSample(2.03,550,400,1100,800,0,0,"+
                settings.CharacterJson+",128,0,0,0,['KeyA','KeyP'],false,null,"+PanelSide+","+PanelSide+"),desktopKeycapsVisible()]");
            if(ParseFrame(preview,true,out _,out _,out bool visible)!="type" || !visible)
                throw new Exception(L("键帽预览无法显示。","Keycap preview unavailable."));
            await web.Deliver("desktopClearKeycaps()");
            await Configure(null,new {typing=false},false);
            if(settings.WatchTyping || settings.WatchKeycaps)throw new Exception(L("敲键反馈未关闭。","Typing feedback stayed enabled."));
            await Configure(null,new {game=false,typing=true,detectPad=false},false);
            if(settings.WatchPad || !settings.WatchTyping || settings.WatchKeycaps)
                throw new Exception(L("跟随模式输入检查失败。","Follow mode routing failed."));
            await Configure(null,new {follow=false,detectPad=true,keycaps=true},false);
            if(!settings.WatchPad || !settings.WatchTyping || !settings.WatchKeycaps)
                throw new Exception(L("固定位置输入检查失败。","Pinned mode routing failed."));
            await Configure(null,new {keycaps=false,follow=true,game=false},false);
            if(!settings.Follow || !settings.WatchTyping || settings.Keycaps || settings.WatchKeycaps)
                throw new Exception(L("托盘快捷操作检查失败。","Tray shortcuts failed."));
            var order=new[]{choices[0][0],choices[1][0]};
            await Configure(initial,new {train=true,follow=true,game=false,trainOrder=order},false);
            if(!settings.TrainActive)throw new Exception(L("开火车设置检查失败。","Train setting failed"));
            await Configure(null,new {follow=false},false);
            if(settings.TrainActive)throw new Exception(L("固定人偶时桌面层错误地扩展至整屏。","Pinned pet expanded the overlay"));
            await Configure(null,new {train=true,follow=true,game=true},false);
            if(settings.TrainActive)throw new Exception(L("游戏模式下桌面层错误地扩展至整屏。","Game mode expanded the overlay"));
            // Restore the opt-outs before reloading the UI. Never ask the test
            // page to probe any physical controller or keyboard.
            await Configure(initial,null,false);
            testEdit=new TaskCompletionSource<string>(TaskCreationOptions.RunContinuationsAsynchronously);
            const string editButton="document.querySelector('#keyboardPlacement .desktopEdit')";
            if(await page.Run("(()=>{const b="+editButton+";if(!b || b.hidden)return false;"+
                    "b.click();return b.getAttribute('aria-busy')==='true'})()")!="true" ||
                await Task.WhenAny(testEdit.Task,Task.Delay(12000))!=testEdit.Task || await testEdit.Task!="keyboard")
                throw new Exception(L("定位入口检查失败。","Desktop editor request failed."));
            using(var check=new DesktopEditor("keyboard")) {
                var patch=await check.Check(environment,settings.Raw,host);
                if(patch==null || !patch.ContainsKey("keyboardPlacement"))
                    throw new Exception(L("未收到桌面定位结果。","No desktop position received."));
                await Configure(null,patch,false);
                var savedPoint=Settings.Object(settings.Raw);
                var point=(Message)savedPoint["keyboardPlacement"];
                if(!(bool)point["fixed"] || Convert.ToDouble(point["y"])>=1 ||
                    (bool)((Message)savedPoint["padPlacement"])["fixed"] || !settings.Follow)
                    throw new Exception(L("定位改变了其他设置。","Desktop positioning changed other settings."));
                await SyncMain(page);
                await page.Deliver("window.fuwaDesktopEditEnded('saved')");
                if(await page.Run(editButton+".hasAttribute('aria-busy')")!="false")
                    throw new Exception(L("定位结束后未恢复设置页。","The editor did not return to Settings."));
                await Configure(initial,null,false);
            }
            pointer.CheckWindow();
            await SyncMain(page);
            await CheckLanguage(page);
            Finish(0,"OK / Win32 layered + noactivate + click-through / input conversion / "+text+
                " / "+ui+" / settings bridge + tray patch + XInput mapping + train mode OK / locale auto + en + zh-CN OK / device routing OK / frame pacing OK / keycaps OK / desktop placement OK");
        }

        void PadChanged(double[] value,bool notify=true) {
            if(value==currentPad)return;
            currentPad=value;
            string sample=Settings.Json.Serialize(value);
            if(sample==padJson)return;
            padJson=sample;
            if(notify)PushPad();
        }
        // Only one dashboard call at a time, with the newest sample replacing
        // any intermediate state. The desktop render never waits for this view.
        async void PushPad() {
            var page=dashboard;
            if(stopping || !uiReady || page==null || main==null ||
                main.WindowState==WindowState.Minimized)return;
            if(sendingPad) {padPending=true;return;}
            sendingPad=true;
            try {
                do {
                    padPending=false;
                    await page.Deliver("window.fuwaDesktopPad("+padJson+")");
                } while(padPending && page==dashboard && !stopping && main.WindowState!=WindowState.Minimized);
            } catch(Exception e){if(!page.Closed)Fail(e.Message);}
            finally {sendingPad=false;}
        }
        void DisconnectPad() {
            gamepad.Reset();
            PadChanged(null);
        }
        void Listen() {
            if(!stopping)pointer.Listen(!paused && editor==null,settings.WatchTyping && !menuOpen && main?.IsActive!=true);
        }
        async void ClearKeycaps() {
            pointer.ClearTyping();
            if(!keycaps.Reset() || stopping)return;
            try {await web.Deliver("desktopClearKeycaps()");}
            catch(Exception e){if(!stopping)Fail(e.Message);}
        }
        // Expand the existing pass-through surface only. The web layer draws
        // small canvases for the train in logical coordinates on this monitor.
        void SetSurface(Pointer.Sample p,bool train) {
            Opacity=0;
            ClearKeycaps();
            reset=true;
            expanded=train;
            surfaceDirty=false;
            Width=train?p.LogicalWidth:PanelSide;
            Height=train?p.LogicalHeight:PanelSide;
            pointer.ResizeSurface(p,train);
            host.UpdateLayout();
        }
        bool Running => !stopping && !paused && !menuOpen && editor==null && frames!=null && changes.CurrentCount!=0;
        void ResumeFrames() {
            if(!Running)return;
            cadence.Wake(clock.Elapsed.TotalMilliseconds);
            if(!busy)frames.At(cadence.Due);
        }
        void WakeInput() {
            // Raw input can arrive at 1000 Hz or more. Coalesce it during
            // active tracking and shorten only a pending idle interval.
            if(cadence.Throttled)ResumeFrames();
        }
        static string ParseFrame(string raw,bool withVisibility,out int x,out int y,out bool visible) {
            var result=Settings.Json.Deserialize<object[]>(raw);
            if(result==null || result.Length!=(withVisibility?4:3) || (withVisibility && !(result[3] is bool)) ||
                !(result[0] is string action) ||
                !(result[1] is int left) || !(result[2] is int top))
                throw new Exception(L("无效的人偶坐标。","The renderer returned invalid companion coordinates."));
            x=left;
            y=top;
            visible=withVisibility && (bool)result[3];
            return action;
        }
        async void Frame() {
            if(!Running || busy)return;
            busy=true;
            double start=clock.Elapsed.TotalMilliseconds;
            bool hidden=false;
            try {
                int stamp=revision;
                long now=(long)start;
                // Poll before the idle check. XInput packet numbers stay
                // unchanged while a button is held, but it remains active.
                bool held=gamepad.Active;
                var pad=settings.WatchPad?gamepad.Read(now):null;
                if(pad!=currentPad) {
                    bool connection=pad==null || currentPad==null;
                    if(connection || held)cadence.Wake(start);
                    // Send the final release and connection changes, but don't
                    // refresh the main window just for centered stick noise.
                    PadChanged(pad,connection || held || gamepad.Active);
                }
                if(gamepad.Active)cadence.Wake(start);
                if(!reset && start<cadence.Due)return;
                Pointer.Sample p;
                if(!pointer.Read(now,out p) || Pointer.OverDashboard(dashboardHandle,p)) {
                    Opacity=0;
                    ClearKeycaps();
                    reset=hidden=true;
                    return;
                }
                bool changedDisplay=!p.SameDisplay(previous);
                cadence.SetTarget(settings.Fps,p.hz);
                if(changedDisplay)reset=true;
                if(settings.TrainActive && (!expanded || changedDisplay || surfaceDirty))SetSurface(p,true);
                bool wasFullscreen=fullscreen;
                bool exact=settings.WatchKeycaps;
                bool checkInput=exact && p.pulse;
                if(settings.Fullscreen && (now>=nextScreen || changedDisplay || checkInput)) {
                    nextScreen=now+250;
                    fullscreen=pointer.Fullscreen(p);
                }
                if(!settings.Fullscreen)fullscreen=false;
                if(fullscreen && wasFullscreen && !reset) {
                    hidden=true;
                    return;
                }
                if(wasFullscreen && !fullscreen)reset=true;
                int hint=avoid;
                if(now>=nextHint || p.mask!=previous.mask || checkInput){
                    nextHint=now+100;
                    avoid=pointer.Hint();
                }
                bool allow=settings.WatchTyping && !fullscreen && avoid!=2 && (p.mask&2)==0 &&
                    !(settings.HideOverText && avoid==1) && (settings.Game || (p.mask==0 && p.delta==0)) &&
                    !Pointer.DashboardActive(dashboardHandle);
                bool pulse=allow && p.pulse && (exact || now>=nextPulse);
                if(pulse && !exact)nextPulse=now+120;
                if(reset)keycaps.Reset();
                string keyboard=exact?keycaps.Frame(allow,pulse,snapshot):
                    !allow?"null":pulse?"true":"false";
                if(reset || pulse || keycaps.Held || p.mask!=0 || p.mask!=previous.mask || p.delta!=0 ||
                    p.px!=previous.px || p.py!=previous.py || hint!=avoid)cadence.Wake(start);
                previous=p;
                bool reduced=settings.Reduced || !SystemParameters.ClientAreaAnimation;
                string js=String.Format(CultureInfo.InvariantCulture,
                    "drawSample({0:F5},{1},{2},{3},{4},{5},{6},{7},{8},{9},{10},{11},{12},{13},{14},{15},{16})",
                    start/1000,p.x,p.y,p.w,p.h,p.mask,p.delta,settings.CharacterJson,
                    settings.Size,reduced?1:0,reset?1:0,avoid,keyboard,fullscreen?"true":"false",padJson,
                    expanded?p.LogicalWidth:PanelSide,expanded?p.LogicalHeight:PanelSide);
                // Visibility belongs to the renderer. Ask in the same call as
                // the draw, and only when actual keycaps were opted into.
                if(exact)js="[..."+js+",desktopKeycapsVisible()]";
                reset=false;
                string raw=await web.Run(js);
                if(!Running || stamp!=revision || surfaceDirty)return;
                string action=ParseFrame(raw,exact,out int x,out int y,out bool visible);
                keycaps.Shown(allow && visible);
                cadence.Drawn(start,action);
                if(fullscreen) {
                    hidden=true;
                    Opacity=0;
                    return;
                }
                if(!expanded)pointer.Place(p,x,y);
                if(Opacity==0)Opacity=1;
            } catch(Exception ex){Fail(ex.Message);}
            finally {
                busy=false;
                if(Running) {
                    var next=hidden?start+1000.0/(currentPad!=null?60:30):cadence.Next(start,currentPad!=null);
                    frames.At(next);
                }
            }
        }
        void Pause() {
            if(editor!=null) {editor.Cancel();return;}
            paused=!paused;
            revision++;
            reset=true;
            if(paused) {frames.Stop(); Opacity=0; ClearKeycaps();}
            Listen();
            if(paused)DisconnectPad();
            else ResumeFrames();
            Menu();
            if(uiReady) _ = SyncMain(dashboard);
        }
        void Menu() {
            tray.Text="NesoMochi Cursor 1.0.0 beta\n"+
                (paused?L("已暂停 · 双击继续","Paused · Double-click to resume"):
                    settings.Keycaps?L("显示实际键位已开启","Show actual keys is on"):L("双击暂停","Double-click to pause"));
            var menu=new Forms.ContextMenuStrip();
            // Never cover the controls or animate the button used to dismiss the tray menu.
            menu.Opened+=delegate {
                editor?.Cancel(true);
                menuOpen=true;
                frames?.Stop();
                revision++;
                Opacity=0;
                Listen();
                ClearKeycaps();
            };
            menu.Closed+=delegate {
                menuOpen=false;
                pointer.Clear();
                Listen();
                reset=true;
                ResumeFrames();
            };
            void Add(string label,Action action,bool selected=false,Forms.ToolStripMenuItem parent=null) {
                var item=new Forms.ToolStripMenuItem(label){Checked=selected};
                item.Click+=delegate {
                    try { action(); }
                    catch(Exception e){Fail(e.Message);}
                };
                (parent?.DropDownItems??menu.Items).Add(item);
            }
            Forms.ToolStripMenuItem Group(string label) {
                var parent=new Forms.ToolStripMenuItem(label);
                menu.Items.Add(parent);
                return parent;
            }
            Add(L("打开主界面","Open main window"),OpenMain);
            Add(paused?L("继续","Resume"):L("暂停","Pause"),Pause);
            if(settings.Keycaps)Add(L("关闭实际键位显示","Turn off actual keys"),()=>{
                ClearKeycaps();
                Patch(new {keycaps=false});
            });
            bool following=settings.Follow && !settings.Game;
            Add(L("跟随鼠标","Follow pointer"),()=>Patch(new {follow=!following,game=false}),following);
            menu.Items.Add(new Forms.ToolStripSeparator());
            var current=Array.Find(choices,row=>row[0]==settings.Character);
            var roles=Group(L("角色 · ","Character · ")+CharacterName(current));
            foreach(var row in choices)
                Add(CharacterName(row),()=>Patch(new {character=row[0]}),settings.Character==row[0],roles);
            var sizes=Group(L("人偶大小 · ","Size · ")+settings.Size+" px");
            foreach(int n in new[]{48,68,92,128,168})
                Add(n+" px",()=>Patch(new {size=n}),settings.Size==n,sizes);
            var languages=Group(L("语言","Language"));
            Add(L("跟随系统","System"),()=>Patch(new {language="auto"}),settings.Language=="auto",languages);
            Add("简体中文",()=>Patch(new {language="zh-CN"}),settings.Language=="zh-CN",languages);
            Add("English",()=>Patch(new {language="en"}),settings.Language=="en",languages);
            Add(L("减少动态效果","Reduce motion"),()=>Patch(new {reduced=!settings.Reduced}),settings.Reduced);
            menu.Items.Add(new Forms.ToolStripSeparator());
            Add(L("退出 NesoMochi Cursor","Quit NesoMochi Cursor"),()=>Finish(0,""));
            var old=tray.ContextMenuStrip;
            tray.ContextMenuStrip=menu;
            if(old!=null) Dispatcher.BeginInvoke((Action)old.Dispose);
        }
        void Warn(string text) {
            if(!stopping)MessageBox.Show(text,Title,MessageBoxButton.OK,MessageBoxImage.Warning);
        }
        public void Fail(string message) {Finish(1,message);}
        void Finish(int code,string text) {
            if(stopping)return;
            stopping=true;
            if(options.Test)Program.Report(code,text);
            else if(code!=0)MessageBox.Show(text,Title,MessageBoxButton.OK,MessageBoxImage.Error);
            Application.Current.Shutdown(code);
        }
    }
    static class Program {
        static string ReportPath=>Path.Combine(Path.GetTempPath(),"FuwaCursor-self-test.txt");
        public static void Report(int code,string text) {
            File.WriteAllText(ReportPath,"exit="+code+Environment.NewLine+text+Environment.NewLine,
                new System.Text.UTF8Encoding(false));
        }
        static void RemoveTestProfile(string dir) {
            // Browser child processes can release their profile shortly after the window closes.
            for(int i=0;i<12 && Directory.Exists(dir);i++) {
                try {Directory.Delete(dir,true);return;}
                catch(IOException) {}
                catch(UnauthorizedAccessException) {}
                Thread.Sleep(125);
            }
            if(Directory.Exists(dir))File.AppendAllText(ReportPath,L("WebView2 仍在占用临时目录。","Temporary WebView2 profile still in use: ")+dir+Environment.NewLine);
        }
        [STAThread] static int Main(string[] args) {
            bool testing=Array.IndexOf(args,"--self-test")>=0;
            string saved=null;
            if(!testing) {
                try {saved=Settings.Read();}
                catch(Exception e) {
                    MessageBox.Show(L("无法读取本地设置，本次使用默认值。","Could not read your settings. This session will use defaults.")+"\n"+e.Message,
                        "NesoMochi Cursor",MessageBoxButton.OK,MessageBoxImage.Warning);
                }
            }
            bool first;
            using(var instance=new Mutex(true,@"Local\FuwaDesktopCursor"+(testing?".Check":""),out first)) {
                if(!first) {
                    if(!testing)MessageBox.Show(L("NesoMochi Cursor 已在运行。请从任务栏托盘菜单操作。","NesoMochi Cursor is already running. Use its system tray menu to open the main window."),"NesoMochi Cursor");
                    return 3;
                }
                string temp=null;
                try {
                    var options=new Options(args);
                    if(testing)temp=Path.Combine(Path.GetTempPath(),"FuwaCursor-test-"+Guid.NewGuid().ToString("N"));
                    var profile=temp??Path.Combine(Settings.Home,options.Software?"WebView-WARP":"WebView");
                    var app=new Application();
                    var panel=new Overlay(options,profile,saved);
                    app.DispatcherUnhandledException+=(_,e)=>{ e.Handled=true;panel.Fail(e.Exception.Message); };
                    return app.Run(panel);
                } catch(Exception e) {
                    if(testing)Report(1,e.ToString());
                    else MessageBox.Show(e.Message,"NesoMochi Cursor",MessageBoxButton.OK,MessageBoxImage.Error);
                    return 1;
                } finally {if(temp!=null)RemoveTestProfile(temp);}
            }
        }
    }
}
