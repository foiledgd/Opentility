/* Deterministic hook shims. No Windows hooks or real input are installed. */
#pragma once
#define OPENTILITY_MOUSE_TEST
#define CALLBACK
typedef intptr_t LRESULT;
typedef uintptr_t WPARAM;
typedef intptr_t LPARAM;
typedef long LONG;
typedef void *HHOOK;
typedef struct { DWORD mouseData,flags; } MSLLHOOKSTRUCT;
enum { VK_MBUTTON=4,VK_XBUTTON1=5,VK_XBUTTON2=6,WH_MOUSE_LL=14,
       WM_MBUTTONDOWN=0x207,WM_MBUTTONUP=0x208,WM_XBUTTONDOWN=0x20b,
       WM_XBUTTONUP=0x20c,WM_LBUTTONDOWN=0x201,WM_RBUTTONDOWN=0x204,
       LLMHF_INJECTED=1,LLMHF_LOWER_IL_INJECTED=2,XBUTTON1=1,XBUTTON2=2 };
static int mouse_hook_installed,mouse_hook_fail;
static LONG InterlockedCompareExchange(volatile LONG *p,LONG value,LONG expected) {
    LONG old=*p;if(old==expected)*p=value;return old;
}
static LONG InterlockedExchange(volatile LONG *p,LONG value){LONG old=*p;*p=value;return old;}
static void *GetModuleHandleW(const void *name){assert(!name);return NULL;}
static HHOOK SetWindowsHookExW(int kind,LRESULT (*callback)(int,WPARAM,LPARAM),void *module,DWORD thread) {
    assert(kind==WH_MOUSE_LL && callback && !module && !thread && !mouse_hook_installed);
    if(mouse_hook_fail)return NULL;
    mouse_hook_installed=1;return &mouse_hook_installed;
}
static int UnhookWindowsHookEx(HHOOK hook) {
    assert(hook==&mouse_hook_installed && mouse_hook_installed);mouse_hook_installed=0;return 1;
}
static LRESULT CallNextHookEx(HHOOK hook,int code,WPARAM message,LPARAM param) {
    (void)hook;(void)code;(void)message;(void)param;return 0;
}
