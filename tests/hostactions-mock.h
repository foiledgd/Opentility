/* Deterministic substitutes for Win32 in the Linux loopback fixture.
   This file never reads or generates system input. */
#pragma once
typedef unsigned int UINT;
typedef uint32_t DWORD;
typedef uint16_t WORD;
typedef void *HKL;
typedef struct {
    UINT type;
    struct { WORD wVk,wScan; DWORD dwFlags; } ki;
    struct { int dx,dy; DWORD mouseData,dwFlags; } mi;
} INPUT;
typedef struct { UINT message,wParam; DWORD lParam,time; } MSG;
enum {
    VK_SHIFT=16,VK_CONTROL=17,VK_MENU=18,VK_LWIN=91,VK_RWIN=92,VK_F12=123,
    MOD_NOREPEAT=0x4000,MAPVK_VSC_TO_VK_EX=3,WM_HOTKEY=0x312,PM_REMOVE=1,
    INPUT_MOUSE=0,INPUT_KEYBOARD=1,KEYEVENTF_EXTENDEDKEY=1,KEYEVENTF_KEYUP=2,
    KEYEVENTF_UNICODE=4,MOUSEEVENTF_MOVE=1,MOUSEEVENTF_LEFTDOWN=2,MOUSEEVENTF_LEFTUP=4,
    MOUSEEVENTF_RIGHTDOWN=8,MOUSEEVENTF_RIGHTUP=16,MOUSEEVENTF_MIDDLEDOWN=32,
    MOUSEEVENTF_MIDDLEUP=64,MOUSEEVENTF_XDOWN=128,MOUSEEVENTF_XUP=256,
    MOUSEEVENTF_WHEEL=2048,MOUSEEVENTF_HWHEEL=4096,WHEEL_DELTA=120
};
#define HIWORD(x) ((WORD)((x)>>16))
#define GetForegroundWindow() NULL
#define GetWindowThreadProcessId(h,t) 0
#define GetKeyboardLayout(t) NULL
#define GetAsyncKeyState(vk) (gp_down(vk) ? -1 : 0)
static int host_reg[0x5000],host_conflict,host_refuse;
static MSG host_queue;
static int host_sent;
static UINT host_size;
static INPUT host_packet[64];
static UINT MapVirtualKeyExW(UINT scan,UINT mode,HKL layout) {
    (void)mode; (void)layout;
    static const int letters[] = {30,48,46,32,18,33,34,35,23,36,37,38,50,49,24,25,16,19,31,20,22,47,17,45,21,44};
    for (UINT i=0; i<26; ++i) if ((UINT)letters[i]==scan) return 'A'+i;
    if (scan>=2 && scan<=11) return '0'+(scan-1)%10;
    if (scan>=59 && scan<=68) return 112+scan-59;
    if (scan==87) return 122;
    if (scan==57) return 32;
    if (scan==0xe04d) return 39;
    return 128+(scan&0x7f);
}
static int RegisterHotKey(void *window,int id,UINT flags,UINT vk) {
    assert(!window && flags==MOD_NOREPEAT && id>=0 && id<0x5000 && !host_reg[id]);
    if ((int)vk==host_conflict) return 0;
    host_reg[id]=(int)vk;
    return 1;
}
static int UnregisterHotKey(void *window,int id) {
    assert(!window && id>=0 && id<0x5000 && host_reg[id]);
    host_reg[id]=0;
    return 1;
}
static int PeekMessageW(MSG *msg,void *window,UINT first,UINT last,UINT flags) {
    assert(!window && first==WM_HOTKEY && last==WM_HOTKEY && flags==PM_REMOVE);
    if (!host_queue.message) return 0;
    *msg=host_queue;
    memset(&host_queue,0,sizeof host_queue);
    return 1;
}
static UINT SendInput(UINT n,INPUT *inputs,int size) {
    assert(n>0 && n<=64 && size==(int)sizeof(INPUT));
    if (host_refuse) return 0;
    ++host_sent;
    host_size=n;
    memcpy(host_packet,inputs,n*sizeof(INPUT));
    return n;
}
