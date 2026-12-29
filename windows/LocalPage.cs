using System;
using System.IO;
using System.Threading.Tasks;
using System.Windows;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

using static Fuwa.UiText;

namespace Fuwa {
    // Only the bundled top-level index page may send settings. A temporary
    // editor has its own receiver. The live overlay has no message channel.
    sealed class LocalPage : IDisposable {
        readonly IWebView2 browser;
        readonly Uri page;
        readonly TaskCompletionSource<bool> loaded=new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        public FrameworkElement Element => (FrameworkElement)browser;
        public bool Closed {get; private set;}
        public LocalPage(string file,bool transparent,bool interactive=false) {
            page=new Uri(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,file));
            if(transparent)browser=new WebView2CompositionControl {
                DefaultBackgroundColor=System.Drawing.Color.Transparent,
                Focusable=interactive, IsHitTestVisible=interactive
            };
            else browser=new WebView2();
        }
        bool Trusted(string address) {
            if(string.Equals(page.AbsoluteUri,address,StringComparison.OrdinalIgnoreCase))return true;
            Uri url;
            return Uri.TryCreate(address,UriKind.Absolute,out url) && url.IsFile
                && String.Equals(page.AbsoluteUri,url.AbsoluteUri,StringComparison.OrdinalIgnoreCase);
        }
        public async Task Open(CoreWebView2Environment environment,Action<string> fail,Action<string> received=null) {
            await browser.EnsureCoreWebView2Async(environment);
            if(Closed)return;
            var core=browser.CoreWebView2;
            var options=core.Settings;
            options.AreDefaultContextMenusEnabled=false;
            options.AreDevToolsEnabled=false;
            options.AreDefaultScriptDialogsEnabled=false;
            options.IsWebMessageEnabled=received!=null;
            options.IsZoomControlEnabled=false;
            options.AreHostObjectsAllowed=false;
            options.IsStatusBarEnabled=false;
            options.AreBrowserAcceleratorKeysEnabled=false;
            options.IsSwipeNavigationEnabled=false;
            options.IsPasswordAutosaveEnabled=false;
            options.IsGeneralAutofillEnabled=false;
            core.NavigationStarting+=(_,e)=>{if(!Trusted(e.Uri)||loaded.Task.IsCompleted)e.Cancel=true;};
            core.FrameNavigationStarting+=(_,e)=>e.Cancel=true;
            core.NewWindowRequested+=(_,e)=>e.Handled=true;
            core.DownloadStarting+=(_,e)=>e.Cancel=true;
            core.LaunchingExternalUriScheme+=(_,e)=>e.Cancel=true;
            core.PermissionRequested+=(_,e)=>e.State=CoreWebView2PermissionState.Deny;
            // Only file navigation is allowed above. Reject remote subresources too.
            core.AddWebResourceRequestedFilter("*",CoreWebView2WebResourceContext.All,
                CoreWebView2WebResourceRequestSourceKinds.All);
            core.WebResourceRequested+=(_,e)=>{
                Uri uri;
                if(Uri.TryCreate(e.Request.Uri,UriKind.Absolute,out uri)) {
                    if(uri.IsFile && new Uri(page,".").IsBaseOf(uri))return;
                    if(uri.Scheme=="data" && e.ResourceContext==CoreWebView2WebResourceContext.Image)return;
                }
                e.Response=environment.CreateWebResourceResponse(null,403,"Blocked","");
            };
            core.ProcessFailed+=(_,e)=>{
                if(!Closed && e.ProcessFailedKind==CoreWebView2ProcessFailedKind.RenderProcessUnresponsive &&
                    browser is WebView2CompositionControl && Element.IsHitTestVisible)
                    fail(L("定位界面没有响应。","The placement editor stopped responding."));
                if(!Closed && (e.ProcessFailedKind==CoreWebView2ProcessFailedKind.RenderProcessExited ||
                    e.ProcessFailedKind==CoreWebView2ProcessFailedKind.BrowserProcessExited))
                    fail(L("WebView2 已退出，请重新启动 NesoMochi Cursor。","WebView2 stopped. Restart NesoMochi Cursor."));
            };
            if(received!=null)core.WebMessageReceived+=(_,e)=>{
                if(Closed || !Trusted(e.Source) || !Trusted(core.Source))return;
                string text;
                try {text=e.TryGetWebMessageAsString();}
                catch(ArgumentException){return;}
                if(text!=null && text.Length<=Settings.Json.MaxJsonLength)received(text);
            };
            core.NavigationCompleted+=(_,e)=>{
                if(e.IsSuccess && Trusted(core.Source))loaded.TrySetResult(true);
                else loaded.TrySetException(new Exception(L("本地页面载入失败 ","Could not load the local page. WebView2 reported ")+e.WebErrorStatus));
            };
            core.Navigate(page.AbsoluteUri);
            await loaded.Task;
        }
        public Task<string> Run(string script) {
            if(Closed)throw new ObjectDisposedException("WebView2");
            var core=browser.CoreWebView2;
            if(!Trusted(core.Source))throw new InvalidOperationException(L("当前页面不允许调用桌面接口。","This page cannot access desktop features."));
            return core.ExecuteScriptAsync(script);
        }
        public async Task Deliver(string calls) {
            if(Closed)return;
            try {
                // ExecuteScriptAsync returns "null" for a thrown exception too.
                if(await Run("(()=>{"+calls+";return true})()")!="true")
                    throw new InvalidOperationException(L("主界面未能应用桌面设置，请检查程序文件是否完整。","The main window could not apply the desktop settings. Check that you extracted all the files."));
            } catch(Exception) when(Closed) {}
        }
        public void Dispose() {
            if(Closed)return;
            Closed=true;
            loaded.TrySetCanceled();
            ((IDisposable)browser).Dispose();
        }
    }
}
