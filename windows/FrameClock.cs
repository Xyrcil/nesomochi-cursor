using System;
using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Threading;
using Microsoft.Win32.SafeHandles;
using static Fuwa.UiText;

namespace Fuwa {
    // Deadlines use frame start, not the end of the WebView round trip. A
    // missed deadline permits one immediate draw, never a queue of old poses.
    sealed class Cadence {
        public int Target {get; private set;}=60;
        int rate=60;
        double lastDraw=-1000, activeUntil;
        public bool Throttled => rate<Target;
        public double Due => lastDraw+1000.0/rate;
        public void SetTarget(int selected,int display) {
            int limit=selected==0?120:selected;
            int next=Math.Min(limit,display>1?display:60);
            if(next!=Target)rate=Target=next;
        }
        public void Wake(double now) {
            activeUntil=now+1100;
            rate=Target;
        }
        public void Drawn(double start,string action) {
            lastDraw=start;
            int limit=Target;
            if(start>=activeUntil) {
                if(action=="sleep")limit=15;
                else if(action=="idle" || action=="sit" || action=="think"
                    || action=="game" || action=="type")limit=24;
            }
            rate=Math.Min(Target,limit);
        }
        public double Next(double now,bool connected) {
            // A resting controller still needs to notice a quick press. Its
            // input checks do not require a browser call on the intervening ticks.
            return connected && Throttled?Math.Min(Due,now+1000.0/Math.Min(60,Target)):Due;
        }
        public static void Check() {
            var c=new Cadence();
            void Require(bool ok) {
                if(!ok)throw new InvalidOperationException(L("刷新率调度检查失败。","Frame pacing check failed."));
            }
            c.SetTarget(0,0);Require(c.Target==60);
            c.SetTarget(0,75);Require(c.Target==75);
            c.SetTarget(0,240);Require(c.Target==120);
            c.SetTarget(240,144);Require(c.Target==144);
            c.SetTarget(30,144);Require(c.Target==30);
            c.SetTarget(165,240);c.Wake(0);c.Drawn(1000,"idle");
            Require(c.Target==165 && !c.Throttled);
            c.Drawn(1200,"sleep");
            Require(c.Throttled && c.Next(1200,true)<c.Due);
            c.Wake(1210);Require(!c.Throttled && c.Due<1210);
        }
    }

    // A single, auto-reset waitable timer does not change system clock
    // resolution. Only the dispatcher touches the WebViews and window state.
    sealed class FrameClock : WaitHandle {
        [DllImport("kernel32.dll",SetLastError=true,ExactSpelling=true)]
        static extern SafeWaitHandle CreateWaitableTimerExW(IntPtr attrs,IntPtr name,uint flags,uint access);
        [DllImport("kernel32.dll",SetLastError=true)]
        static extern bool SetWaitableTimer(SafeWaitHandle handle,ref long due,int period,IntPtr callback,IntPtr data,bool resume);
        [DllImport("kernel32.dll")] static extern bool CancelWaitableTimer(SafeWaitHandle handle);
        const uint HighResolution=2, SynchronizeAndModify=0x100002;
        readonly Stopwatch clock;
        readonly Dispatcher ui;
        readonly Action tick,dispatch;
        readonly RegisteredWaitHandle registration;
        volatile bool closed;
        int posted;
        bool armed;
        double deadline;

        static Win32Exception Error() {
            int code=Marshal.GetLastWin32Error();
            return new Win32Exception(code,L("绘制定时器不可用，Windows 错误 ","Frame timer unavailable. Windows error ")+code);
        }
        public FrameClock(Stopwatch clock,Dispatcher ui,Action tick) {
            this.clock=clock;
            this.ui=ui;
            this.tick=tick;
            dispatch=Dispatch;
            var handle=CreateWaitableTimerExW(IntPtr.Zero,IntPtr.Zero,HighResolution,SynchronizeAndModify);
            if(handle.IsInvalid && Marshal.GetLastWin32Error()==87) {
                // Windows 10 releases before 1803 lack the high-resolution flag.
                handle.Dispose();
                handle=CreateWaitableTimerExW(IntPtr.Zero,IntPtr.Zero,0,SynchronizeAndModify);
            }
            if(handle.IsInvalid)throw Error();
            SafeWaitHandle=handle;
            registration=ThreadPool.RegisterWaitForSingleObject(this,(_,__)=>Post(),null,Timeout.Infinite,false);
        }
        void Post() {
            if(closed || Interlocked.Exchange(ref posted,1)!=0)return;
            if(!ui.HasShutdownStarted)ui.BeginInvoke(DispatcherPriority.Render,dispatch);
        }
        void Dispatch() {
            Interlocked.Exchange(ref posted,0);
            if(closed || !armed)return;
            armed=false;
            if(clock.Elapsed.TotalMilliseconds<deadline)At(deadline);
            else tick();
        }
        public void At(double when) {
            if(closed || (armed && deadline<=when))return;
            armed=true;
            deadline=when;
            double ms=when-clock.Elapsed.TotalMilliseconds;
            if(ms<=0) {Post();return;}
            long duration=-(long)Math.Ceiling(ms*10000.0);
            if(!SetWaitableTimer(SafeWaitHandle,ref duration,0,IntPtr.Zero,IntPtr.Zero,false))
                throw Error();
        }
        public void Stop() {
            armed=false;
            CancelWaitableTimer(SafeWaitHandle);
        }
        protected override void Dispose(bool disposing) {
            if(disposing && !closed) {
                closed=true;
                Stop();
                registration?.Unregister(null);
            }
            base.Dispose(disposing);
        }
    }
}
