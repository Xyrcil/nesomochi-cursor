using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Windows.Interop;

using static Fuwa.UiText;

namespace Fuwa {
    // The mouse sink captures short clicks and wheel ticks. The optional
    // keyboard sink reads only the device category in the Raw Input header.
    sealed class Pointer : IDisposable {
        [StructLayout(LayoutKind.Sequential)] struct Point { public int x, y; }
        [StructLayout(LayoutKind.Sequential)] struct Rect { public int x, y, right, bottom; }
        [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)] struct Monitor {
            public int size; public Rect bounds, work; public uint flags;
            [MarshalAs(UnmanagedType.ByValTStr,SizeConst=32)] public string device;
        }
        // Only dmSize and dmDisplayFrequency are needed from DEVMODEW.
        [StructLayout(LayoutKind.Explicit,Size=220)] struct DisplayMode {
            [FieldOffset(68)] public ushort size;
            [FieldOffset(184)] public uint hz;
        }
        [StructLayout(LayoutKind.Sequential)] struct Device {
            public ushort page, usage; public uint flags; public IntPtr target;
        }
        [StructLayout(LayoutKind.Sequential)] struct Header {
            public uint type, size; public IntPtr device, param;
        }
        [StructLayout(LayoutKind.Sequential)] struct MousePacket {
            public Header header;
            public ushort flags, padding, changes;
            public short delta;
            public uint rawButtons;
            public int x, y;
            public uint extra;
        }

        [DllImport("user32.dll")] static extern bool GetCursorPos(out Point pos);
        [DllImport("user32.dll")] static extern short GetAsyncKeyState(int button);
        [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window,IntPtr unused);
        [DllImport("user32.dll")] static extern IntPtr GetKeyboardLayout(uint thread);
        [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern uint MapVirtualKeyEx(uint code,uint mode,IntPtr layout);
        [DllImport("user32.dll")] static extern IntPtr MonitorFromPoint(Point pt, int flags);
        [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr window,int flags);
        [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern bool GetMonitorInfo(IntPtr screen, ref Monitor m);
        [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern bool EnumDisplaySettings(string name, int number, ref DisplayMode mode);
        [DllImport("shcore.dll")] static extern int GetDpiForMonitor(IntPtr m, int type, out uint x, out uint y);
        [DllImport("user32.dll",SetLastError=true)] static extern bool RegisterRawInputDevices(ref Device d, uint count, int size);
        [DllImport("user32.dll",EntryPoint="GetRawInputData")] static extern uint ReadHeader(IntPtr raw, uint cmd, out Header p, ref uint len, uint header);
        [DllImport("user32.dll",EntryPoint="GetRawInputData")] static extern uint ReadMouse(IntPtr raw, uint cmd, out MousePacket p, ref uint len, uint header);
        [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] static extern IntPtr GetDesktopWindow();
        [DllImport("user32.dll")] static extern IntPtr GetShellWindow();
        [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr window,out Rect client);
        [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr window,ref Point origin);
        [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr window,out Rect bounds);
        [DllImport("user32.dll",EntryPoint="GetWindowLongW")] static extern int Style(IntPtr hwnd, int index);
        [DllImport("user32.dll",EntryPoint="SetWindowLongW")] static extern int SetStyle(IntPtr hwnd, int index, int style);
        [DllImport("user32.dll", SetLastError=true)] static extern bool SetWindowPos(IntPtr hwnd, IntPtr order, int x, int y, int w, int h, int flags);
        [DllImport("user32.dll")] static extern int GetSystemMetrics(int code);

        [StructLayout(LayoutKind.Sequential)] struct CursorInfo{
            public int size, flags; public IntPtr shape; public Point position;
        }
        [StructLayout(LayoutKind.Sequential)] struct UiState {
            public int size,flags; public IntPtr active,focus,capture,menu,move,caret;
            public Rect caretRect;
        }
        [DllImport("user32.dll")] static extern bool GetCursorInfo(ref CursorInfo info);
        [DllImport("user32.dll")] static extern IntPtr LoadCursor(IntPtr instance, IntPtr name);
        [DllImport("user32.dll")] static extern bool GetGUIThreadInfo(uint thread,ref UiState state);
        readonly IntPtr iBeam=LoadCursor(IntPtr.Zero,new IntPtr(32513));
        // Inspect system cursor type and menu flags only. A common edit
        // cursor is a hint, not a guarantee that all visible text is covered.
        public int Hint(){
            var state=new UiState { size=Marshal.SizeOf(typeof(UiState)) };
            if(GetGUIThreadInfo(0,ref state)&&(state.flags&(4|8|16))!=0)return 2;
            var info=new CursorInfo {size=Marshal.SizeOf(typeof(CursorInfo))};
            return GetCursorInfo(ref info)&&info.flags==1&&info.shape==iBeam?1:0;
        }
        const int WS_EX_TRANSPARENT=0x20, WS_EX_TOOLWINDOW=0x80, WS_EX_LAYERED=0x80000, WS_EX_NOACTIVATE=0x08000000;
        const int PassThrough = WS_EX_TRANSPARENT|WS_EX_TOOLWINDOW|WS_EX_NOACTIVATE|WS_EX_LAYERED;
        readonly HwndSource source;
        public Pointer(IntPtr handle) {
            source = HwndSource.FromHwnd(handle);
            ProtectSurface();
        }
        void ProtectSurface() {
            int style=Style(source.Handle,-20);
            if((style&PassThrough)!=PassThrough)SetStyle(source.Handle,-20,style|PassThrough);
            CheckWindow();
        }
        public void CheckWindow() {
            if ((Style(source.Handle,-20)&PassThrough)!=PassThrough)
                throw new InvalidOperationException(L("无法设置透明、鼠标穿透和禁止抢焦点。","Windows could not make the overlay transparent, click-through and non-activating."));
        }

        static Win32Exception NativeError(string operation) {
            int code=Marshal.GetLastWin32Error();
            return new Win32Exception(code,operation+L("（Windows 错误 "," (Windows error ")+code+L("）",")"));
        }

        int presses, wheel;
        bool registered, keyboard, pulse;
        public Action Activity;
        Sample display;
        long refreshDisplay;
        void Register(ushort usage,bool enabled) {
            var d = new Device {page=1, usage=usage, flags=enabled ? 0x100u : 1u,
                                target=enabled ? source.Handle : IntPtr.Zero};
            if (!RegisterRawInputDevices(ref d,1,Marshal.SizeOf(typeof(Device))))
                throw NativeError(L("无法更新输入设备设置。","Could not update the input device settings."));
        }
        public void Listen(bool enabled,bool typing=false) {
            bool wantKeyboard=enabled && typing;
            if (keyboard && !wantKeyboard) {
                keyboard=pulse=false;
                Register(6,false);
            }
            if (registered!=enabled) {
                Register(2,enabled);
                if (enabled) source.AddHook(Message);
                else source.RemoveHook(Message);
                registered=enabled;
                refreshDisplay=0;
                Clear();
            }
            if (!keyboard && wantKeyboard) {
                Register(6,true);
                keyboard=true;
            }
        }
        public void ClearTyping() { pulse=false; }
        public void Clear() { presses=wheel=0; ClearTyping(); }
        public void Dispose() {
            Activity=null;
            if (registered && !source.IsDisposed) Listen(false);
        }
        const uint RID_HEADER=0x10000005, RID_INPUT=0x10000003;
        static readonly uint headerSize=(uint)Marshal.SizeOf(typeof(Header)), mouseSize=(uint)Marshal.SizeOf(typeof(MousePacket));
        IntPtr Message(IntPtr h, int msg, IntPtr wp, IntPtr lp, ref bool handled) {
            // WM_DISPLAYCHANGE, WM_DPICHANGED and WM_SETTINGCHANGE.
            if(msg==0x7e || msg==0x2e0 || msg==0x1a)refreshDisplay=0;
            if (msg!=0xff) return IntPtr.Zero;
            uint size=headerSize;
            Header header;
            if(ReadHeader(lp,RID_HEADER,out header,ref size,headerSize)!=headerSize)return IntPtr.Zero;
            if(header.type==1) {
                // No keyboard payload, key code, key direction or event history.
                if(keyboard) {pulse=true;Activity?.Invoke();}
            } else if (header.type==0 && header.size==mouseSize) {
                size=mouseSize;
                MousePacket packet;
                if(ReadMouse(lp,RID_INPUT,out packet,ref size,headerSize)==mouseSize) {
                    Observe(packet.changes,packet.delta);
                    if(packet.changes!=0 || packet.x!=0 || packet.y!=0 || (packet.flags&1)!=0)Activity?.Invoke();
                }
            }
            return IntPtr.Zero;
        }
        // Latch brief presses even when UP arrives before the next rendered frame.
        void Observe(ushort flags,short delta) {
            if ((flags&1)!=0) presses|=1;
            if ((flags&4)!=0) presses|=2;
            if ((flags&16)!=0) presses|=4;
            if ((flags&0x0400)!=0) wheel-=delta;
            if ((flags&0x0800)!=0) wheel+=delta;
        }
        public void CheckInput() {
            Observe(1,0); Observe(2,0); Observe(4,0); Observe(16,0); Observe(0x400,120);
            if (presses!=7 || wheel!=-120) throw new Exception(L("鼠标按键和滚轮转换检查失败。","Mouse packet conversion failed"));
            Observe(0x800,120);
            if(wheel!=0) throw new Exception(L("横向滚轮转换检查失败。","Horizontal wheel conversion failed"));
            presses=0;
            var left=new Sample {left=-2560,top=-180,px=-2559,py=-179,pixelWidth=2560,pixelHeight=1440,scale=1.5};
            var other=left;
            other.left=0;
            var scaled=left;
            scaled.scale=2;
            if(left.SameDisplay(other) || left.SameDisplay(scaled) || left.w!=1707 || left.h!=960
                || Math.Abs(left.x*left.scale-1)>1e-7 || Math.Abs(left.y*left.scale-1)>1e-7
                || scaled.w!=1280 || scaled.h!=720)throw new Exception(L("显示器坐标转换检查失败。","Monitor conversion failed"));
        }

        public struct Sample {
            public int mask,delta,left,top,px,py,pixelWidth,pixelHeight,hz;
            public bool pulse;
            public double scale;
            public IntPtr screen;
            public bool SameDisplay(Sample other) {
                return screen==other.screen && left==other.left && top==other.top && scale==other.scale
                    && pixelWidth==other.pixelWidth && pixelHeight==other.pixelHeight;
            }
            // Preserve sub-DIP precision for the hand's contact point.
            public double x=>(px-left)/scale;
            public double y=>(py-top)/scale;
            public double LogicalWidth=>pixelWidth/scale;
            public double LogicalHeight=>pixelHeight/scale;
            public int w=>(int)Math.Round(LogicalWidth);
            public int h=>(int)Math.Round(LogicalHeight);
        }
        public bool Read(long now,out Sample result) {
            if(!Locate(now,out result))return false;
            int mask=presses;
            if(GetAsyncKeyState(1)<0)mask|=1;
            if(GetAsyncKeyState(2)<0)mask|=2;
            if(GetAsyncKeyState(4)<0)mask|=4;
            if (GetSystemMetrics(23)!=0) mask=(mask&4)|((mask&1)<<1)|((mask&2)>>1);
            result.pulse=pulse;
            result.mask=mask; result.delta=wheel;
            Clear();
            return true;
        }
        // A placement request chooses one display even if following is
        // paused. No mouse button, keyboard or controller query is needed.
        public Sample EditScreen() {
            refreshDisplay=0;
            if(!Locate(0,out Sample p))throw new InvalidOperationException(
                L("无法确定指针所在的屏幕。","Could not locate the display under the pointer."));
            return p;
        }
        bool Locate(long now,out Sample result) {
            result=new Sample();
            Point p;
            if (!GetCursorPos(out p)) return false;
            var screen=MonitorFromPoint(p,2);
            if(screen!=display.screen || now>=refreshDisplay) {
                var info=new Monitor {size=Marshal.SizeOf(typeof(Monitor)),device=string.Empty};
                if(!GetMonitorInfo(screen,ref info))return false;
                var mode=new DisplayMode {size=(ushort)Marshal.SizeOf(typeof(DisplayMode))};
                int hz=EnumDisplaySettings(info.device,-1,ref mode)?(int)mode.hz:0;
                uint dx,dy;
                Rect b=info.bounds;
                display=new Sample {
                    screen=screen,left=b.x,top=b.y,pixelWidth=b.right-b.x,pixelHeight=b.bottom-b.y,hz=hz,
                    scale=GetDpiForMonitor(screen,0,out dx,out dy)==0 && dx!=0 ? dx/96.0 : 1
                };
                refreshDisplay=now+5000;
            }
            result=display;
            result.px=p.x; result.py=p.y;
            return true;
        }
        public static bool OverDashboard(IntPtr window,Sample p) {
            Rect b;
            return window!=IntPtr.Zero && window==GetForegroundWindow() && GetWindowRect(window,out b)
                && p.px>=b.x && p.px<b.right && p.py>=b.y && p.py<b.bottom;
        }
        public static bool DashboardActive(IntPtr window) {
            return window!=IntPtr.Zero && window==GetForegroundWindow();
        }
        // This cache describes a layout, not the user's input. Translate the
        // displayed positions only, including left/right and extended keys.
        IntPtr layout;
        readonly int[] virtualKeys=new int[Keycaps.Positions.Length];
        public string CurrentKeycaps(IntPtr dashboard) {
            var window=GetForegroundWindow();
            if(window==IntPtr.Zero || window==dashboard)return "null";
            uint thread=GetWindowThreadProcessId(window,IntPtr.Zero);
            if(thread==0)return "null";
            var current=GetKeyboardLayout(thread);
            if(current==IntPtr.Zero)return "null";
            if(current!=layout) {
                const uint ScanToVirtualExtended=3;
                for(int i=0;i<virtualKeys.Length;i++)
                    virtualKeys[i]=(int)MapVirtualKeyEx(Keycaps.Positions[i],ScanToVirtualExtended,current);
                layout=current;
            }
            // The sign bit reports only the current down state. Never use
            // the "pressed since last call" bit, keyboard messages or text.
            return Keycaps.Snapshot(i=>virtualKeys[i]>0 && GetAsyncKeyState(virtualKeys[i])<0);
        }
        public bool Fullscreen(Sample screen) {
            var foreground=GetForegroundWindow();
            if(foreground==IntPtr.Zero || foreground==source.Handle || foreground==GetDesktopWindow()
                || foreground==GetShellWindow())return false;
            var origin=new Point();
            Rect client;
            if(!GetClientRect(foreground,out client)
                || !ClientToScreen(foreground,ref origin))return false;
            // Compare the client area, so maximized windows with a title bar
            // or taskbar aren't treated as fullscreen video or games.
            return origin.x<=screen.left+1 && origin.y<=screen.top+1
                && origin.x+client.right>=screen.left+screen.pixelWidth-1
                && origin.y+client.bottom>=screen.top+screen.pixelHeight-1;
        }
        int lastX=int.MinValue, lastY=int.MinValue;
        const int SWP_NOACTIVATE=0x10, SWP_NOSIZE=1, SWP_NOZORDER=4;
        public static void PositionEditor(IntPtr handle,Sample monitor) {
            void Place(int x,int y,int w,int h) {
                if(!SetWindowPos(handle,IntPtr.Zero,x,y,w,h,SWP_NOACTIVATE|SWP_NOZORDER))
                    throw NativeError(L("无法打开桌面定位窗口。","Could not position the desktop editor."));
            }
            // Let WPF switch to the target monitor's DPI before sizing the
            // still-invisible editor. Otherwise its suggested DPI bounds can
            // replace the requested pixel rectangle on a mixed-scale desktop.
            if(MonitorFromWindow(handle,2)!=monitor.screen)
                Place(monitor.left+monitor.pixelWidth/2,monitor.top+monitor.pixelHeight/2,16,16);
            Place(monitor.left,monitor.top,monitor.pixelWidth,monitor.pixelHeight);
        }
        public static bool EditorFits(IntPtr handle,Sample m) {
            return GetWindowRect(handle,out Rect b) && b.x==m.left && b.y==m.top &&
                b.right-b.x==m.pixelWidth && b.bottom-b.y==m.pixelHeight;
        }
        public void ResizeSurface(Sample point,bool train) {
            // WPF sizes use logical units. Set the exact monitor pixel bounds
            // here so fractional scaling cannot create a gap at the right edge.
            lastX=lastY=int.MinValue;
            if(train && !SetWindowPos(source.Handle,new IntPtr(-1),point.left,point.top,
                point.pixelWidth,point.pixelHeight,SWP_NOACTIVATE))
                throw NativeError(L("无法调整桌面人偶窗口大小。","Could not resize the desktop companion window."));
            ProtectSurface();
        }
        public void Place(Sample point, int x, int y) {
            x=point.left+(int)Math.Round(x*point.scale);
            y=point.top+(int)Math.Round(y*point.scale);
            if (x==lastX && y==lastY) return;
            if(!SetWindowPos(source.Handle,new IntPtr(-1),x,y,0,0,SWP_NOACTIVATE|SWP_NOSIZE))
                throw NativeError(L("无法移动桌面人偶。","Could not move the desktop companion."));
            lastX=x;lastY=y;
        }
    }
}
