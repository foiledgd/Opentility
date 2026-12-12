/*
 * Opentility desktop remaps. Register only the user's chosen hotkeys. No
 * hooks, recorded input, shell, external callbacks or background install.
 * Called from the loopback server's single thread. See REMAPPING.md.
 */
#pragma once
#include <stdint.h>
#include <string.h>

enum {
    HA_FIRST = 0x4f00, HA_COUNT = 24, HA_TEXT = 32,
    HA_LEASE = 6000, HA_HOLD = 6000, HA_STALE = 160
};

typedef struct {
    int source, vk, a, b, target;
    char kind;
    uint16_t text[HA_TEXT];
    int length;
    uint64_t since, next;
} HostBinding;

static HostBinding ha_rows[HA_COUNT];
static int ha_count;
static uint64_t ha_heartbeat;
static const char *ha_status = "off";

/* USB usages to IBM PC scan positions. Convert to virtual keys using the
 * foreground layout when the user starts, including non-US letter positions. */
static int ha_vk(int hid) {
    static const uint16_t scans[] = {
        0,0,0,0,
        30,48,46,32,18,33,34,35,23,36,37,38,50,49,24,25,16,19,31,20,22,47,17,45,21,44,
        2,3,4,5,6,7,8,9,10,11,
        28,1,14,15,57,12,13,26,27,43,43,39,40,41,51,52,53,58,
        59,60,61,62,63,64,65,66,67,68,87,0,0xe037,70,0,
        0xe052,0xe047,0xe049,0xe053,0xe04f,0xe051,0xe04d,0xe04b,0xe050,0xe048
    };
    static const int mods[] = {0xa2,0xa0,0xa4,0x5b,0xa3,0xa1,0xa5,0x5c};
    if (hid >= 224 && hid <= 231) return mods[hid-224];
    if (hid == 70) return 0x2c; /* Print Screen */
    if (hid == 72) return 0x13; /* Pause */
    if (hid >= 83 && hid <= 101) {
        /* Num Lock, operators, extended Enter, digits 1-9 and 0, decimal,
           ISO extra key, then application menu. */
        static const int pad[] = {0x90,0x6f,0x6a,0x6d,0x6b,0x0d,0x61,0x62,0x63,0x64,
                                  0x65,0x66,0x67,0x68,0x69,0x60,0x6e,0xe2,0x5d};
        return pad[hid-83];
    }
    if (hid >= 104 && hid <= 115) return 0x7c + hid - 104; /* F13-F24 */
    if (hid < 4 || hid >= (int)(sizeof scans / sizeof *scans) || !scans[hid]) return 0;
    HKL layout = GetKeyboardLayout(GetWindowThreadProcessId(GetForegroundWindow(),NULL));
    return (int)MapVirtualKeyExW(scans[hid],MAPVK_VSC_TO_VK_EX,layout);
}
static int ha_source(int hid) {
    return (hid >= 4 && hid <= 39) || (hid >= 44 && hid <= 49) ||
           (hid >= 51 && hid <= 68) || (hid >= 73 && hid <= 82) ||
           (hid >= 84 && hid <= 87) || (hid >= 89 && hid <= 99) || (hid >= 104 && hid <= 115);
}

/* Fixed USB consumer usages to the corresponding Windows media, navigation
   and app keys. Windows chooses any application configured for those keys. */
static int ha_consumer(int usage) {
    static const int actions[][2] = {
        {548,0xa6},{549,0xa7},{551,0xa8},{550,0xa9},{545,0xaa},{554,0xab},{547,0xac},
        {226,0xad},{234,0xae},{233,0xaf},{181,0xb0},{182,0xb1},{183,0xb2},{205,0xb3},
        {394,0xb4},{404,0xb6},{402,0xb7}
    };
    for (size_t i=0; i<sizeof actions / sizeof *actions; ++i)
        if (actions[i][0] == usage) return actions[i][1];
    return 0;
}

/* Strict decimal fields. Reject overflow, signs where inappropriate and
 * extra separators. Each row is bounded by the header's CRLF. */
static int ha_number(const char **at,int low,int high,int *out) {
    const char *p = *at;
    int neg = *p == '-', value = 0;
    if (neg) { if (low >= 0) return 0; ++p; }
    const char *start = p;
    while (*p >= '0' && *p <= '9') {
        if (p - start >= 3) return 0;
        value = value * 10 + (*p++ - '0');
    }
    if (p == start || (p - start > 1 && *start == '0') || (neg && value == 0)) return 0;
    value = neg ? -value : value;
    if (value < low || value > high) return 0;
    *at = p;
    *out = value;
    return 1;
}
static int ha_text(const char **at, HostBinding *row) {
    const char *p = *at;
    int pair = 0;
    while (*p != ';' && *p != '\r') {
        if (row->length >= HA_TEXT) return 0;
        int unit = 0;
        for (int j = 0; j < 4; ++j) {
            char c = *p++;
            if (c >= '0' && c <= '9') unit = (unit << 4) + c - '0';
            else if (c >= 'a' && c <= 'f') unit = (unit << 4) + c - 'a' + 10;
            else if (c >= 'A' && c <= 'F') unit = (unit << 4) + c - 'A' + 10;
            else return 0;
        }
        if (unit < 32 || (unit >= 127 && unit < 160) || unit >= 0xfffe ||
            (unit >= 0x2028 && unit <= 0x202e) || (unit >= 0x2066 && unit <= 0x2069) ||
            pair != (unit >= 0xdc00 && unit <= 0xdfff)) return 0;
        pair = unit >= 0xd800 && unit <= 0xdbff;
        row->text[row->length++] = (uint16_t)unit;
    }
    *at = p;
    return !pair && row->length > 0;
}

static int ha_parse(const char *p,HostBinding *rows) {
    if (strncmp(p,"start;",6)) return 0;
    p += 5;
    int n = 0;
    while (*p == ';') {
        if (n == HA_COUNT) return 0;
        HostBinding *r = &rows[n++];
        ++p;
        if (!ha_number(&p,4,115,&r->source) || !ha_source(r->source) || *p++ != ',') return 0;
        r->vk = ha_vk(r->source);
        if (!r->vk || r->vk == VK_F12 || !*p || p[1] != ',') return 0;
        r->kind = *p;
        p += 2;
        switch (r->kind) {
            case 't':
                if (!ha_text(&p,r)) return 0;
                break;
            case 'c':
                if (!ha_number(&p,1,554,&r->b) || !(r->target = ha_consumer(r->b))) return 0;
                break;
            case 'k':
                if (!ha_number(&p,0,15,&r->a) || *p++ != ',' ||
                    !ha_number(&p,4,231,&r->b)) return 0;
                r->target = ha_vk(r->b);
                if (!r->target || r->target == VK_F12) return 0;
                break;
            case 'm': case 'v': case 's': {
                int limit = r->kind == 's' ? 8 : 64;
                if (!ha_number(&p,-limit,limit,&r->a) || *p++ != ',' ||
                    !ha_number(&p,-limit,limit,&r->b) || (!r->a && !r->b)) return 0;
                break;
            }
            case 'o':
                if (!ha_number(&p,1,12,&r->a)) return 0;
                break;
            case 'b':
                if (!ha_number(&p,1,5,&r->a)) return 0;
                break;
            default: return 0;
        }
    }
    if (strncmp(p,"\r\n",2)) return 0;
    /* Never feed a synthesized target into another source, even through
       coincident keys on an alternate layout. Reject the entire request. */
    for (int i = 0; i < n; ++i) {
        for (int j = 0; j < n; ++j) {
            if ((i != j && rows[i].vk == rows[j].vk) || rows[i].target == rows[j].vk) return 0;
        }
    }
    return n;
}

static int ha_stop(const char *reason) {
    for (int i=0; i<ha_count; ++i) UnregisterHotKey(NULL,HA_FIRST+i);
    ha_count = 0;
    ha_heartbeat = 0;
    memset(ha_rows,0,sizeof ha_rows);
    ha_status = reason;
    return 0;
}

static int ha_down(int vk) { return GetAsyncKeyState(vk) < 0; }
static int ha_modified(void) {
    return ha_down(VK_CONTROL) || ha_down(VK_SHIFT) || ha_down(VK_MENU) ||
           ha_down(VK_LWIN) || ha_down(VK_RWIN);
}
static int ha_active(uint64_t now) {
    if (!ha_count) return 0;
    if (ha_down(VK_F12)) return ha_stop("f12");
    if (now - ha_heartbeat >= HA_LEASE) return ha_stop("expired");
    return 1;
}
static int ha_start(const char *value,uint64_t now) {
    HostBinding rows[HA_COUNT] = {0};
    int n = ha_parse(value,rows);
    ha_stop("invalid");
    if (!n) return 0;
    if (ha_down(VK_F12)) return ha_stop("f12");
    /* Drain any events from a previous mapping before reusing the IDs. */
    MSG msg;
    for (int i=0; i<256 && PeekMessageW(&msg,NULL,WM_HOTKEY,WM_HOTKEY,PM_REMOVE); ++i)
        if (i == 255) return ha_stop("blocked");
    for (int i=0; i<n; ++i) {
        if (!RegisterHotKey(NULL,HA_FIRST+i,MOD_NOREPEAT,(UINT)rows[i].vk))
            return ha_stop("conflict");
        ha_rows[ha_count++] = rows[i];
    }
    ha_heartbeat = now;
    ha_status = "active";
    return 1;
}

static void ha_key(INPUT *e,int vk,int up) {
    e->type = INPUT_KEYBOARD;
    e->ki.wVk = (WORD)vk;
    e->ki.dwFlags = up ? KEYEVENTF_KEYUP : 0;
    if ((vk >= 0x21 && vk <= 0x28) || vk == 0x2c || vk == 0x2d || vk == 0x2e ||
        vk == VK_LWIN || vk == VK_RWIN || vk == 0x5d || vk == 0x6f || vk == 0x90 ||
        vk == 0xa3 || vk == 0xa5 || (vk >= 0xa6 && vk <= 0xb7))
        e->ki.dwFlags |= KEYEVENTF_EXTENDEDKEY;
}

static int ha_speed(int delta,uint64_t elapsed) {
    if (elapsed >= 500 || !delta) return delta;
    int speed = delta * (100 + (int)elapsed * 4 / 5) / 500;
    return speed ? speed : (delta > 0 ? 1 : -1);
}

/* Submit the entire tap as one SendInput batch. No clipboard access and no
 * simulated key or button stays pressed between calls. */
static int ha_send(const HostBinding *r,uint64_t elapsed) {
    INPUT events[HA_TEXT * 2] = {0};
    UINT n = 0;
    if (r->kind == 'o') {
        /* Only the ordinal of an explicitly mapped OBS action. Never send
           source key information to the UI or any external service. */
        char event[48];
        int nbytes = snprintf(event,sizeof event,"event: op-obs\ndata: %d\n\n",r->a);
        int delivered = 0;
        for (int i=0; i<MAX_CLIENTS; ++i) {
            X68Client *c = &clients[i];
            if (!c->stream || c->fd == INVALID_SOCKET) continue;
            if (send_bytes(c->fd,event,nbytes)) delivered = 1;
            else finish_client(c);
        }
        return delivered || ha_stop("blocked");
    } else if (r->kind == 't') {
        for (int i=0; i<r->length; ++i) {
            events[n].type = INPUT_KEYBOARD;
            events[n].ki.wScan = r->text[i];
            events[n].ki.dwFlags = KEYEVENTF_UNICODE;
            events[n+1] = events[n];
            events[n+1].ki.dwFlags |= KEYEVENTF_KEYUP;
            n += 2;
        }
    } else if (r->kind == 'k' || r->kind == 'c') {
        const int mods[] = {VK_CONTROL,VK_SHIFT,VK_MENU,VK_LWIN};
        for (int i=0; i<4; ++i) if (r->a & (1<<i)) ha_key(&events[n++],mods[i],0);
        ha_key(&events[n++],r->target,0);
        ha_key(&events[n++],r->target,1);
        if (r->b == 88) { /* Numpad Enter */
            events[n-2].ki.dwFlags |= KEYEVENTF_EXTENDEDKEY;
            events[n-1].ki.dwFlags |= KEYEVENTF_EXTENDEDKEY;
        }
        for (int i=3; i>=0; --i) if (r->a & (1<<i)) ha_key(&events[n++],mods[i],1);
    } else if (r->kind == 'b') {
        static const DWORD down[] = {0,MOUSEEVENTF_LEFTDOWN,MOUSEEVENTF_RIGHTDOWN,
            MOUSEEVENTF_MIDDLEDOWN,MOUSEEVENTF_XDOWN,MOUSEEVENTF_XDOWN};
        static const DWORD up[] = {0,MOUSEEVENTF_LEFTUP,MOUSEEVENTF_RIGHTUP,
            MOUSEEVENTF_MIDDLEUP,MOUSEEVENTF_XUP,MOUSEEVENTF_XUP};
        events[0].type = events[1].type = INPUT_MOUSE;
        events[0].mi.dwFlags = down[r->a];
        events[1].mi.dwFlags = up[r->a];
        if (r->a >= 4) events[0].mi.mouseData = events[1].mi.mouseData = (DWORD)(r->a-3);
        n = 2;
    } else if (r->kind == 's') {
        for (int i=0; i<2; ++i) {
            int delta = i ? r->b : r->a;
            if (!delta) continue;
            events[n].type = INPUT_MOUSE;
            events[n].mi.dwFlags = i ? MOUSEEVENTF_WHEEL : MOUSEEVENTF_HWHEEL;
            events[n++].mi.mouseData = (DWORD)(delta * WHEEL_DELTA);
        }
    } else {
        events[0].type = INPUT_MOUSE;
        events[0].mi.dwFlags = MOUSEEVENTF_MOVE;
        events[0].mi.dx = r->kind == 'v' ? ha_speed(r->a,elapsed) : r->a;
        events[0].mi.dy = r->kind == 'v' ? ha_speed(r->b,elapsed) : r->b;
        n = 1;
    }
    UINT sent = SendInput(n,events,sizeof(INPUT));
    if (sent == n) return 1;
    /* A partially accepted sequence might leave a modifier or click down.
       Send only the remaining release edges, then immediately stop. */
    if (sent > 0 && sent < n) {
        for (UINT i=sent; i<n; ++i) {
            if ((events[i].type == INPUT_KEYBOARD && (events[i].ki.dwFlags & KEYEVENTF_KEYUP)) ||
                (r->kind == 'b' && i == 1)) SendInput(1,&events[i],sizeof(INPUT));
        }
    }
    return ha_stop("blocked");
}

static void ha_tick(uint64_t now) {
    if (!ha_active(now)) return;
    MSG msg;
    for (int i=0; i<HA_COUNT && PeekMessageW(&msg,NULL,WM_HOTKEY,WM_HOTKEY,PM_REMOVE); ++i) {
        if (msg.message != WM_HOTKEY || msg.wParam < HA_FIRST || msg.wParam >= (UINT)(HA_FIRST+ha_count))
            continue;
        HostBinding *r = &ha_rows[msg.wParam-HA_FIRST];
        if (HIWORD(msg.lParam) != r->vk || ha_modified() ||
            (int32_t)((uint32_t)now - msg.time) > HA_STALE) continue;
        if (!ha_send(r,0)) return;
        if (r->kind == 'm' || r->kind == 'v' || r->kind == 's') {
            r->since = now;
            r->next = now + (r->kind == 's' ? 250 : 16);
        }
    }
    for (int i=0; i<ha_count; ++i) {
        HostBinding *r = &ha_rows[i];
        if (!r->next) continue;
        uint64_t elapsed = now - r->since;
        if (!ha_down(r->vk) || ha_modified() || elapsed >= HA_HOLD) { r->next = 0; continue; }
        if (now < r->next) continue;
        if (!ha_send(r,elapsed)) return;
        r->next = now + (r->kind == 's' ? 110 : 16);
    }
}

static int ha_dispatch(SOCKET fd,const char *request) {
    const char *value = NULL;
    for (const char *p=request; (p=strstr(p,"\r\n")) != NULL;) {
        p += 2;
        if (!strncmp(p,"\r\n",2)) break;
        if (!_strnicmp(p,"X-Actions:",10)) {
            if (value) { value=NULL; break; }
            value = p + 10;
            value += strspn(value," \t");
        }
    }
    int ok = 0;
    uint64_t now = ticks();
    const char *status = "invalid";
    if (value && !strncmp(value,"stop\r\n",6)) {
        ha_stop("off");
        ok = 1;
        status = ha_status;
    } else if (value && !strncmp(value,"ping\r\n",6)) {
        if ((ok = ha_active(now))) ha_heartbeat = now;
        status = ha_status;
    } else if (value && !strncmp(value,"start;",6)) {
        int live = 0;
        for (int i=0; i<MAX_CLIENTS; ++i)
            if (clients[i].stream && clients[i].fd != INVALID_SOCKET) live=1;
        if (live) ok = ha_start(value,now);
        else ha_stop("blocked");
        status = ha_status;
    }
    char body[112],head[800];
    int n=snprintf(body,sizeof body,"{\"ok\":%s,\"active\":%s,\"status\":\"%s\"}",
                   ok ? "true" : "false",ha_count ? "true" : "false",status);
    if (n<=0 || n>=(int)sizeof body) return 0;
    int len=snprintf(head,sizeof head,"HTTP/1.1 200 OK\r\n" EXTRA_HEADERS
                     "Content-Type: application/json\r\nContent-Length: %d\r\n\r\n%s",n,body);
    if (len>0 && len<(int)sizeof head) send_bytes(fd,head,len);
    return 0;
}
