using System;
using System.Runtime.InteropServices;

using static Fuwa.UiText;

namespace Fuwa {
    // XInput 1.4 is part of Windows 10/11. Spread disconnected slot checks
    // across frames so an empty bus never delays four calls in one frame.
    sealed class Gamepad {
        [StructLayout(LayoutKind.Sequential)] struct State {
            public uint number;
            public ushort buttons;
            public byte lt,rt;
            public short lx,ly,rx,ry;
        }
        [DllImport("xinput1_4.dll")]
        [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
        static extern uint XInputGetState(int index,out State state);

        static double Axis(short n) {return n/(n<0?32768.0:32767.0);}
        static double[] Decode(State s) {
            double Button(int bit)=>(s.buttons&bit)!=0?1:0;
            return new double[] {
                Axis(s.lx),-Axis(s.ly),Axis(s.rx),-Axis(s.ry),
                Button(0x1000),Button(0x2000),Button(0x4000),Button(0x8000),
                Button(0x100),Button(0x200),s.lt/255.0,s.rt/255.0,
                Button(32),Button(16),Button(64),Button(128),Button(1),Button(2),Button(4),Button(8),
                0 // The documented XInput state has no Guide bit.
            };
        }
        static bool InUse(double[] values) {
            // Match Fuwa.pad.hardware so resting drift cannot keep a high
            // refresh rate or wake the preview when the model stays asleep.
            for(int i=0;i<values.Length;i++)
                if(Math.Abs(values[i])>(i<4?0.115:0.045))return true;
            return false;
        }
        int slot=-1, probe;
        long nextScan;
        uint packet;
        double[] current;
        public bool Active {get;private set;}
        public void Reset() {
            slot=-1;
            probe=0;
            packet=0;
            nextScan=0;
            current=null;
            Active=false;
        }
        public double[] Read(long now) {
            if(slot<0 && now<nextScan)return null;
            int index=slot>=0?slot:probe;
            State s;
            if(XInputGetState(index,out s)!=0) {
                bool lost=slot>=0;
                Reset();
                probe=lost?index:(index+1)%4;
                nextScan=now+(lost?200:400);
                return null;
            }
            slot=index;
            if(current==null || s.number!=packet) {
                packet=s.number;
                current=Decode(s);
                Active=InUse(current);
            }
            return current;
        }
        public static void CheckMapping() {
            var p=Decode(new State { lx=short.MinValue,ly=short.MaxValue,rx=short.MaxValue,ry=short.MinValue,
                lt=255,rt=51,buttons=0x91a9 });
            if (p.Length!=21 || p[0]!=-1 || p[1]!=-1 || p[2]!=1 || p[3]!=1 ||
                p[4]!=1 || p[5]!=0 || p[7]!=1 || p[8]!=1 || p[10]!=1 || p[11]!=0.2 ||
                p[12]!=1 || p[13]!=0 || p[15]!=1 || p[16]!=1 || p[19]!=1 || p[20]!=0 || !InUse(p) ||
                InUse(Decode(new State { lx=-3600,rt=11 })) || !InUse(Decode(new State {lx=-3800})) ||
                !InUse(Decode(new State { rt=12 })))
                throw new InvalidOperationException(L("手柄输入转换检查失败。","XInput conversion failed"));
        }
    }
}
