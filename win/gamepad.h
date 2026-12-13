/*
 * Opentility's optional Xbox 360 and DualShock 4 output. All calls run on the loopback
 * server thread. No work starts until gp_start(). There are no hooks,
 * key logs or input streams sent back to the application.
 *
 * Client ABI checked against the public ViGEmClient SDK:
 * https://github.com/nefarius/ViGEmClient/tree/master/include/ViGEm
 * The client DLL and the installed Windows bus driver are separate.
 */
#pragma once
#include <stdint.h>
#include <stddef.h>
#include <string.h>
#include <math.h>

enum {
    GP_OFF = 0, GP_ANALOG = 1, GP_DIGITAL = 2,
    GP_X360 = 0, GP_DS4 = 1,
    GP_KEY_COUNT = 24, GP_RELEASE_MS = 300, GP_TIMEOUT_MS = 5000,
    GP_SUCCESS = 0x20000000
};

typedef struct {
    uint16_t buttons;
    uint8_t lt, rt;
    int16_t lx, ly, rx, ry;
} GpReport;
_Static_assert(sizeof(GpReport) == 12 && offsetof(GpReport, lx) == 4, "XUSB report layout");

/* Public ViGEm Common.h DS4_REPORT ABI (natural two-byte alignment).
   Basic buttons, sticks and triggers only: no fabricated touch/gyro data. */
typedef struct {
    uint8_t lx, ly, rx, ry;
    uint16_t buttons;
    uint8_t special, lt, rt;
} GpDs4Report;
_Static_assert(sizeof(GpDs4Report) == 10 && offsetof(GpDs4Report, buttons) == 4 &&
    offsetof(GpDs4Report, rt) == 8, "DS4 report layout");
static uint8_t gp_ds4_axis(int16_t input, int invert) {
    int n = input;
    if (!invert) return (uint8_t)(n >= 0 ? 128 + (n * 127 + 16383) / 32767
        : 128 - (-n * 128 + 16384) / 32768);
    return (uint8_t)(n >= 0 ? 128 - (n * 128 + 16383) / 32767
        : 128 + (-n * 127 + 16384) / 32768);
}
static GpDs4Report gp_ds4_report(GpReport input) {
    GpDs4Report out = {0};
    out.lx = gp_ds4_axis(input.lx,0); out.ly = gp_ds4_axis(input.ly,1);
    out.rx = gp_ds4_axis(input.rx,0); out.ry = gp_ds4_axis(input.ry,1);
    /* Opposite D-pad directions cancel independently. Neutral is HAT 8,
       not zero (north). The four cardinal and four diagonal states follow
       DS4_DPAD_DIRECTIONS in the SDK. */
    static const uint8_t hats[16] = {8,0,4,8,6,7,5,6,2,1,3,2,8,0,4,8};
    out.buttons = hats[input.buttons & 15];
    static const uint8_t source[10] = {4,5,6,7,8,9,12,13,14,15};
    static const uint8_t target[10] = {13,12,14,15,8,9,5,6,4,7};
    for (int i=0;i<10;i++) if (input.buttons & (1u << source[i]))
        out.buttons |= (uint16_t)(1u << target[i]);
    out.lt = input.lt; out.rt = input.rt;
    if (out.lt) out.buttons |= 1u << 10;
    if (out.rt) out.buttons |= 1u << 11;
    return out;
}

typedef struct {
    void *library;
    void *(*alloc)(void);
    void (*free)(void *);
    uint32_t (*connect)(void *);
    void (*disconnect)(void *);
    void *(*target_alloc)(void);
    void (*target_free)(void *);
    uint32_t (*add)(void *, void *);
    uint32_t (*remove)(void *, void *);
    uint32_t (*update)(void *, void *, GpReport);
    void *(*ds4_alloc)(void);
    uint32_t (*ds4_update)(void *, void *, GpDs4Report);
} GpApi;

#ifdef ATTACKTING_PAD_TEST
/* Inject a deterministic client, clock and virtual buttons. */
static uint64_t gp_clock(void);
static int gp_down(int vk);
static const char *gp_load(GpApi *api);
static void gp_unload(GpApi *api);
#else
static uint64_t gp_clock(void) {
    static LONGLONG hz;
    LARGE_INTEGER freq, t;
    if (!hz) {
        if (!QueryPerformanceFrequency(&freq) || freq.QuadPart <= 0) return GetTickCount64();
        hz = freq.QuadPart;
    }
    QueryPerformanceCounter(&t);
    return (uint64_t)(t.QuadPart / hz) * 1000u + (uint64_t)((t.QuadPart % hz) * 1000 / hz);
}
static int gp_down(int vk) {
    /* The high bit reports the state now. The low bit is unreliable. */
    return GetAsyncKeyState(vk) < 0;
}
static const char *gp_load(GpApi *api) {
    const WCHAR *path=bundle_client();
    if(!path) return "missing";
    HMODULE dll = LoadLibraryExW(path, NULL, LOAD_LIBRARY_SEARCH_SYSTEM32);
    if (!dll) return "client";
    api->library = (void *)dll;
#define GP_ENTRY(member,symbol) do { \
    FARPROC proc = GetProcAddress(dll, symbol); \
    if (!proc) return "client"; \
    _Static_assert(sizeof(proc) == sizeof(api->member), "Windows function pointer size"); \
    memcpy(&api->member, &proc, sizeof(proc)); \
} while (0)
    GP_ENTRY(alloc, "vigem_alloc");
    GP_ENTRY(free, "vigem_free");
    GP_ENTRY(connect, "vigem_connect");
    GP_ENTRY(disconnect, "vigem_disconnect");
    GP_ENTRY(target_alloc, "vigem_target_x360_alloc");
    GP_ENTRY(target_free, "vigem_target_free");
    GP_ENTRY(add, "vigem_target_add");
    GP_ENTRY(remove, "vigem_target_remove");
    GP_ENTRY(update, "vigem_target_x360_update");
    GP_ENTRY(ds4_alloc, "vigem_target_ds4_alloc");
    GP_ENTRY(ds4_update, "vigem_target_ds4_update");
#undef GP_ENTRY
    return NULL;
}
static void gp_unload(GpApi *api) {
    if (api->library) FreeLibrary((HMODULE)api->library);
}
#endif

typedef struct {
    int mode, connected, attached, controller;
    GpApi api;
    void *client, *target;
    uint64_t heartbeat, last_tick;
    int keys[GP_KEY_COUNT], ramp, stick_pct, trigger_pct;
    double axis[6];
    GpReport previous;
    int sent;
} GpSession;
static GpSession gp;
static const char *gp_message = "off";
static int gp_mode(void) { return gp.mode; }
static const char *gp_status(void) { return gp_message; }
static int gp_controller(void) { return gp.controller; }
static uint32_t gp_update(GpReport value) {
    return gp.controller == GP_DS4 ? gp.api.ds4_update(gp.client,gp.target,gp_ds4_report(value))
        : gp.api.update(gp.client,gp.target,value);
}

/* A zero key means unassigned. F12 is exclusively the emergency stop. */
static int gp_valid_key(int vk) {
    return vk == 0 || vk == 8 || vk == 9 || vk == 13 || vk == 20 ||
        (vk >= 16 && vk <= 18) || (vk >= 32 && vk <= 40) ||
        vk == 45 || vk == 46 || (vk >= '0' && vk <= '9') ||
        (vk >= 'A' && vk <= 'Z') || (vk >= 96 && vk <= 122) ||
        (vk >= 160 && vk <= 165) || (vk >= 186 && vk <= 192) ||
        (vk >= 219 && vk <= 222) || vk == 226;
}
static int gp_config_ok(int mode, const int *keys, size_t n) {
    if (mode == GP_ANALOG) return n == 0;
    if (mode != GP_DIGITAL || !keys || (n != GP_KEY_COUNT && n != GP_KEY_COUNT + 3)) return 0;
    int bound = 0;
    for (int i=0; i<GP_KEY_COUNT; ++i) {
        if (!gp_valid_key(keys[i])) return 0;
        if (keys[i]) bound = 1;
    }
    return bound && (n == GP_KEY_COUNT ||
        (keys[24] >= 0 && keys[24] <= 700 && keys[25] >= 20 && keys[25] <= 100 &&
         keys[26] >= 20 && keys[26] <= 100));
}
static int gp_invalid(void) { gp_message = "invalid"; return 0; }

static int gp_close(const char *reason) {
    if (gp.attached) {
        GpReport neutral = {0};
        gp_update(neutral);
        gp.api.remove(gp.client, gp.target);
    }
    if (gp.target) gp.api.target_free(gp.target);
    if (gp.connected) gp.api.disconnect(gp.client);
    if (gp.client) gp.api.free(gp.client);
    gp_unload(&gp.api);
    memset(&gp, 0, sizeof gp);
    gp_message = reason;
    return 0;
}
static void gp_stop(void) { gp_close("off"); }
static int gp_send(GpReport value) {
    if (!gp.attached) return 0;
    if (!gp.sent || memcmp(&value, &gp.previous, sizeof value) != 0) {
        if (gp_update(value) != GP_SUCCESS) return gp_close("update");
        gp.previous = value;
        gp.sent = 1;
    }
    gp_message = gp.mode == GP_DIGITAL ? "digital" : "analog";
    return 1;
}

/* 1 = analog, 2 = digital. Digital order is left UDLR, right UDLR, LT, RT,
 * D-pad UDLR, Start, Back, L3, R3, LB, RB, A, B, X, Y.
 * Optional trailing settings are ramp milliseconds and stick/trigger percent. */
static int gp_start_target(int controller, int mode, const int *keys, size_t n) {
    if ((controller != GP_X360 && controller != GP_DS4) || !gp_config_ok(mode, keys, n)) return gp_invalid();
    if (gp_down(123)) return gp_close("f12");
    if (gp.attached && gp.controller != controller) gp_close("off");
    if (!gp.attached) {
        const char *error = gp_load(&gp.api);
        if (error) return gp_close(error);
        gp.client = gp.api.alloc();
        if (!gp.client) return gp_close("client");
        if (gp.api.connect(gp.client) != GP_SUCCESS) return gp_close("driver");
        gp.connected = 1;
        gp.controller = controller;
        gp.target = controller == GP_DS4 ? gp.api.ds4_alloc() : gp.api.target_alloc();
        if (!gp.target || gp.api.add(gp.client, gp.target) != GP_SUCCESS) return gp_close("target");
        gp.attached = 1;
    }
    /* A configuration change reuses the connected controller, never
       inheriting held controls or an old ramp from the previous mode. */
    memset(gp.keys, 0, sizeof gp.keys);
    memset(gp.axis, 0, sizeof gp.axis);
    if (mode == GP_DIGITAL) memcpy(gp.keys, keys, sizeof gp.keys);
    gp.ramp = n == 27 ? keys[24] : 0;
    gp.stick_pct = n == 27 ? keys[25] : 100;
    gp.trigger_pct = n == 27 ? keys[26] : 100;
    gp.mode = mode;
    gp.heartbeat = gp.last_tick = gp_clock();
    gp.sent = 0;
    return gp_send((GpReport){0});
}
static int gp_start(int mode, const int *keys, size_t n) {
    return gp_start_target(GP_X360,mode,keys,n);
}

static int gp_active(uint64_t now) {
    if (gp.mode == GP_OFF) return 0;
    if (gp_down(123)) return gp_close("f12");
    if (now - gp.heartbeat >= GP_TIMEOUT_MS) return gp_close("expired");
    return 1;
}
/* [buttons, lt, rt, lx, ly, rx, ry]. Stick ranges match signed XInput.
 * A malformed request cannot extend the watchdog or wrap a field. */
static int gp_report(const int *r, size_t n) {
    uint64_t now = gp_clock();
    if (!gp_active(now)) return 0;
    if (gp.mode != GP_ANALOG || n != 7 || !r || (r[0] & ~0xf3ff) ||
        r[1] < 0 || r[1] > 255 || r[2] < 0 || r[2] > 255) return gp_invalid();
    for (int i=3; i<7; ++i)
        if (r[i] < -32768 || r[i] > 32767) return gp_invalid();
    GpReport value = {(uint16_t)r[0], (uint8_t)r[1], (uint8_t)r[2],
        (int16_t)r[3], (int16_t)r[4], (int16_t)r[5], (int16_t)r[6]};
    gp.heartbeat = now;
    return gp_send(value);
}

static void gp_slew(double *a, double *b, double x, double y, double step) {
    double dx = x - *a, dy = y - *b;
    double length = sqrt(dx*dx + dy*dy);
    if (length <= step) {
        *a = x;
        *b = y;
    } else if (length > 0) {
        *a += dx * (step / length);
        *b += dy * (step / length);
    }
}
static int16_t gp_stick_value(double x) {
    double value = x * gp.stick_pct / 100.0;
    if (value <= -1) return INT16_MIN;
    if (value >= 1) return INT16_MAX;
    return (int16_t)(value < 0 ? (value * 32768 - 0.5) : (value * 32767 + 0.5));
}
static void gp_digital(uint64_t now) {
    int down[GP_KEY_COUNT] = {0};
    for (int i=0; i<GP_KEY_COUNT; ++i)
        if (gp.keys[i]) down[i] = gp_down(gp.keys[i]) != 0;
    double step = gp.ramp ? (double)(now - gp.last_tick) / gp.ramp : 2.0;
    gp.last_tick = now;
    for (int i=0; i<2; ++i) {
        int j = i * 4;
        double x = down[j+3] - down[j+2], y = down[j] - down[j+1];
        if (x && y) {
            x *= 0.7071067811865475;
            y *= 0.7071067811865475;
        }
        gp_slew(&gp.axis[i*2], &gp.axis[i*2+1], x, y, step);
    }
    for (int i=0; i<2; ++i) {
        double *trigger = &gp.axis[4+i], target = down[8+i];
        double delta = target - *trigger;
        *trigger += delta > step ? step : delta < -step ? -step : delta;
    }
    if (down[10] && down[11]) down[10] = down[11] = 0;
    if (down[12] && down[13]) down[12] = down[13] = 0;
    GpReport value = {0};
    for (int j=0; j<14; ++j)
        if (down[10+j]) value.buttons |= (uint16_t)(1u << (j < 10 ? j : j+2));
    value.lx = gp_stick_value(gp.axis[0]);
    value.ly = gp_stick_value(gp.axis[1]);
    value.rx = gp_stick_value(gp.axis[2]);
    value.ry = gp_stick_value(gp.axis[3]);
    value.lt = (uint8_t)(gp.axis[4] * 255 * gp.trigger_pct / 100.0 + 0.5);
    value.rt = (uint8_t)(gp.axis[5] * 255 * gp.trigger_pct / 100.0 + 0.5);
    gp_send(value);
}

/* Tick while active, including when no incoming application messages arrive.
 * Request handlers check the lease too, so a late ping cannot revive it. */
static void gp_tick(void) {
    if (gp.mode == GP_OFF) return;
    uint64_t now = gp_clock();
    if (!gp_active(now)) return;
    if (gp.mode == GP_DIGITAL) gp_digital(now);
    else if (now - gp.heartbeat >= GP_RELEASE_MS) gp_send((GpReport){0});
}
static int gp_ping(void) {
    uint64_t now = gp_clock();
    if (!gp_active(now)) return 0;
    if (gp.mode == GP_DIGITAL) gp.heartbeat = now;
    return 1;
}
