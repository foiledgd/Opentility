/*
 * Native controller tests with a simulated ViGEm client, monotonic clock
 * and explicitly injected digital states. No OS input or driver access.
 *
 * cc -std=c11 -O2 -Wall -Wextra -Werror tests/test-gamepad.c -lm -o /tmp/test-pad
 * /tmp/test-pad
 */
#include <assert.h>
#include <stdio.h>
#define ATTACKTING_PAD_TEST
#include "../win/gamepad.h"

enum FailAt { OK, MISSING, ENTRY, ALLOC, CONNECT, TARGET, ADD, UPDATE };
static enum FailAt fault;
static int loaded, allocated, online, reserved, present;
static int attempts, successes;
static GpReport last;
static GpDs4Report last_ds4;
static int allocated_kind, ds4_attempts;
static uint64_t now = 100;
static int simulated[256], sampled[256];

static uint64_t gp_clock(void) { return now; }
static int gp_down(int vk) {
    assert(vk > 0 && vk < 256);
    ++sampled[vk];
    return simulated[vk];
}
static void *test_alloc(void) {
    assert(loaded && !allocated);
    if (fault == ALLOC) return NULL;
    allocated = 1;
    return &allocated;
}
static void test_free(void *c) {
    assert(c == &allocated && allocated && !online);
    allocated = 0;
}
static uint32_t test_connect(void *c) {
    assert(c == &allocated && allocated && !online);
    if (fault == CONNECT) return 1;
    online = 1;
    return GP_SUCCESS;
}
static void test_disconnect(void *c) {
    assert(c == &allocated && online && !present && !reserved);
    online = 0;
}
static void *test_reserve(void) {
    assert(online && !reserved);
    if (fault == TARGET) return NULL;
    reserved = 1;
    allocated_kind = GP_X360;
    return &reserved;
}
static void *test_ds4_reserve(void) {
    void *target = test_reserve();
    allocated_kind = GP_DS4;
    return target;
}
static void test_release(void *t) {
    assert(t == &reserved && reserved && !present);
    reserved = 0;
}
static uint32_t test_add(void *c, void *t) {
    assert(c == &allocated && t == &reserved && reserved && !present);
    if (fault == ADD) return 1;
    present = 1;
    return GP_SUCCESS;
}
static uint32_t test_remove(void *c, void *t) {
    assert(c == &allocated && t == &reserved && present);
    present = 0;
    return GP_SUCCESS;
}
static uint32_t test_update(void *c, void *t, GpReport value) {
    assert(c == &allocated && t == &reserved && present);
    assert(allocated_kind == GP_X360);
    ++attempts;
    if (fault == UPDATE) return 1;
    last = value;
    ++successes;
    return GP_SUCCESS;
}
static uint32_t test_ds4_update(void *c, void *t, GpDs4Report value) {
    assert(c == &allocated && t == &reserved && present && allocated_kind == GP_DS4);
    ++attempts; ++ds4_attempts;
    if (fault == UPDATE) return 1;
    last_ds4 = value; ++successes;
    return GP_SUCCESS;
}
static const char *gp_load(GpApi *api) {
    assert(!loaded);
    if (fault == MISSING) return "missing";
    loaded = 1;
    api->library = &loaded;
    if (fault == ENTRY) return "client";
    *api = (GpApi){&loaded, test_alloc, test_free, test_connect, test_disconnect,
        test_reserve, test_release, test_add, test_remove, test_update,
        test_ds4_reserve, test_ds4_update};
    return NULL;
}
static void gp_unload(GpApi *api) {
    assert(!allocated && !online && !reserved && !present);
    assert(loaded == !!api->library);
    loaded = 0;
}
static void idle(const char *reason) {
    assert(!loaded && !allocated && !online && !reserved && !present && gp_mode() == GP_OFF);
    assert(!strcmp(gp_status(), reason));
    for (int i=0; i<GP_KEY_COUNT; i++) assert(!gp.keys[i]);
}
static void neutral(void) {
    GpReport zero = {0};
    assert(!memcmp(&last, &zero, sizeof zero));
}
static void check_cleanup(void) {
    const char *reasons[] = {"", "missing", "client", "client", "driver", "target", "target", "update"};
    for (int i=MISSING; i<=UPDATE; ++i) {
        fault = (enum FailAt)i;
        assert(!gp_start(GP_ANALOG, NULL, 0));
        idle(reasons[i]);
    }
    fault = OK;
    assert(gp_start(GP_ANALOG, NULL, 0));
    fault = UPDATE;
    assert(!gp_report((int[]){1,0,0,0,0,0,0}, 7));
    idle("update");
    fault = OK;
    assert(gp_start(GP_ANALOG, NULL, 0));
    gp_stop();
    gp_stop();
    idle("off");
}
static void check_reports(void) {
    int report[7] = {0xf3ff,0,255,-32768,32767,-1234,1234};
    assert(gp_start(GP_ANALOG, NULL, 0));
    neutral();
    assert(gp_mode() == 1 && !strcmp(gp_status(), "analog"));
    assert(gp_report(report, 7));
    assert(last.buttons == 0xf3ff && last.lt == 0 && last.rt == 255);
    assert(last.lx == -32768 && last.ly == 32767 && last.rx == -1234 && last.ry == 1234);
    int before = successes;
    assert(gp_report(report, 7) && successes == before);
    assert(!gp_report(NULL, 7) && !gp_report(report, 6) && !gp_report(report, 8));
    int invalid[] = {0x400,256,-1,32768,-32769,32768,-32769};
    for (int i=0; i<7; ++i) {
        int old = report[i];
        report[i] = invalid[i];
        assert(!gp_report(report, 7));
        report[i] = old;
    }
    assert(successes == before);
    assert(gp_report(report, 7));
    now += 299;
    gp_tick();
    assert(successes == before);
    now++;
    gp_tick();
    neutral();
    assert(successes == before + 1 && gp_mode() == 1);
    now += 3000;
    assert(gp_ping());
    now += 1700;
    assert(!gp_report(report, 7));
    idle("expired");
    assert(!gp_ping());
    idle("expired");
}
static void check_mapping(void) {
    int keys[24];
    for (int i=0; i<24; ++i) keys[i] = 'A'+i;
    assert(gp_start(GP_DIGITAL, keys, 24));
    assert(gp_mode() == 2 && !strcmp(gp_status(), "digital"));
    for (int i=0; i<24; ++i) {
        simulated[keys[i]] = 1;
        gp_tick();
        if (i >= 10) assert(last.buttons == (1 << (i < 20 ? i-10 : i-8)));
        else {
            int values[] = {last.ly, -last.ly, -last.lx, last.lx,
                            last.ry, -last.ry, -last.rx, last.rx, last.lt, last.rt};
            assert(values[i] == (i >= 8 ? 255 : i%4 == 1 || i%4 == 2 ? 32768 : 32767));
        }
        simulated[keys[i]] = 0;
        gp_tick();
        neutral();
    }
    simulated['A'] = simulated['D'] = 1;
    gp_tick();
    assert(last.lx == 23170 && last.ly == 23170);
    simulated['B'] = simulated['C'] = 1;
    simulated['K'] = simulated['L'] = simulated['M'] = simulated['N'] = 1;
    gp_tick();
    neutral();
    memset(simulated, 0, sizeof simulated);
    gp_stop();
    idle("off");
}
static void check_sensitivity(void) {
    int keys[27] = {'W','S','A','D',0,0,0,0,'Q','E', [24] = 100,80,50};
    memset(sampled, 0, sizeof sampled);
    assert(gp_start(GP_DIGITAL, keys, 27));
    simulated['W'] = simulated['Q'] = simulated['Z'] = 1;
    now += 50;
    gp_tick();
    assert(last.ly == 13107 && last.lt == 64);
    now += 50;
    gp_tick();
    assert(last.ly == 26214 && last.lt == 128);
    for (int vk=0; vk<256; ++vk) {
        int wanted = vk == 123 || vk == 'W' || vk == 'S' || vk == 'A' || vk == 'D' ||
                     vk == 'Q' || vk == 'E';
        assert(wanted == !!sampled[vk]);
    }
    simulated['W'] = simulated['Q'] = simulated['Z'] = 0;
    now += 100;
    gp_tick();
    neutral();
    now += 4500;
    assert(gp_ping());
    now += 1200;
    gp_tick();
    assert(gp_mode() == 2);
    now += 3800;
    assert(!gp_ping());
    idle("expired");
}
static void check_stop(void) {
    const int keys[24] = {[20] = 32};
    assert(gp_start(GP_DIGITAL, keys, 24));
    simulated[32] = 1;
    gp_tick();
    assert(last.buttons == 0x1000);
    simulated[123] = 1;
    gp_tick();
    neutral();
    idle("f12");
    assert(!gp_start(GP_ANALOG, NULL, 0));
    idle("f12");
    simulated[123] = 0;
    assert(!gp_ping());
    gp_tick();
    idle("f12");
    assert(gp_start(GP_DIGITAL, keys, 24));
    gp_tick();
    assert(last.buttons == 0x1000);
    assert(gp_start(GP_ANALOG, NULL, 0));
    gp_tick();
    neutral();
    simulated[123] = 1;
    assert(!gp_report((int[]){1,0,0,0,0,0,0}, 7));
    idle("f12");
    memset(simulated, 0, sizeof simulated);
}
static void check_validation(void) {
    int keys[27] = {0};
    assert(!gp_start(0, NULL, 0));
    assert(!gp_start(3, keys, 27));
    assert(!gp_start(1, keys, 27));
    assert(!gp_start(2, NULL, 24));
    assert(!gp_start(2, keys, 24));
    keys[0] = 'W';
    assert(!gp_start(2, keys, 26));
    assert(!gp_start(2, keys, 27));
    int invalid[] = {-1,1,2,123,255,256,0x7fffffff};
    for (size_t i=0; i<sizeof invalid / sizeof invalid[0]; ++i) {
        keys[1] = invalid[i];
        assert(!gp_start(2, keys, 24));
    }
    keys[1] = 0; keys[24] = 700; keys[25] = 20; keys[26] = 100;
    assert(gp_start(2, keys, 27));
    keys[24] = 701;
    assert(!gp_start(2, keys, 27));
    assert(gp_mode() == 2);
    gp_stop();
    idle("off");
}
static void ds4_neutral(void) {
    assert(last_ds4.lx == 128 && last_ds4.ly == 128 && last_ds4.rx == 128 && last_ds4.ry == 128);
    assert(last_ds4.buttons == 8 && !last_ds4.special && !last_ds4.lt && !last_ds4.rt);
}
static void check_ds4(void) {
    assert(!gp_start_target(2,GP_ANALOG,NULL,0));
    const char *reasons[] = {"", "missing", "client", "client", "driver", "target", "target", "update"};
    for (int i=MISSING;i<=UPDATE;i++) {
        fault=(enum FailAt)i;
        assert(!gp_start_target(GP_DS4,GP_ANALOG,NULL,0)); idle(reasons[i]);
    }
    fault=OK;
    assert(gp_start_target(GP_DS4,GP_ANALOG,NULL,0));
    assert(gp_controller()==GP_DS4 && allocated_kind==GP_DS4); ds4_neutral();
    const int hats[16]={8,0,4,8,6,7,5,6,2,1,3,2,8,0,4,8};
    for (int i=0;i<16;i++) {
        assert(gp_report((int[]){i,0,0,0,0,0,0},7));
        assert(last_ds4.buttons==hats[i]);
    }
    const int source[10]={4,5,6,7,8,9,12,13,14,15};
    const int target[10]={13,12,14,15,8,9,5,6,4,7};
    for (int i=0;i<10;i++) {
        assert(gp_report((int[]){1<<source[i],0,0,0,0,0,0},7));
        assert(last_ds4.buttons==((1<<target[i])|8));
    }
    assert(gp_report((int[]){0,1,255,-32768,32767,32767,-32768},7));
    assert(last_ds4.lx==0 && last_ds4.ly==0 && last_ds4.rx==255 && last_ds4.ry==255);
    assert(last_ds4.lt==1 && last_ds4.rt==255 && last_ds4.buttons==(8|0xC00));
    int before=ds4_attempts;
    assert(gp_report((int[]){0,1,255,-32768,32767,32767,-32768},7));
    assert(ds4_attempts==before);
    now+=GP_RELEASE_MS; gp_tick(); ds4_neutral();
    for (int n=-32768;n<32767;n++) {
        assert(gp_ds4_axis((int16_t)n,0)<=gp_ds4_axis((int16_t)(n+1),0));
        assert(gp_ds4_axis((int16_t)n,1)>=gp_ds4_axis((int16_t)(n+1),1));
    }
    const int keys[27]={[0]='W',[8]='Q',[20]=32,[24]=0,100,100};
    assert(gp_start_target(GP_DS4,GP_DIGITAL,keys,27));
    simulated['W']=simulated['Q']=simulated[32]=1; gp_tick();
    assert(last_ds4.ly==0 && last_ds4.lt==255 && last_ds4.buttons==(8|0x400|0x20));
    simulated[123]=1; gp_tick(); ds4_neutral(); idle("f12");
    memset(simulated,0,sizeof simulated);
    assert(gp_start_target(GP_DS4,GP_ANALOG,NULL,0));
    now+=GP_TIMEOUT_MS; gp_tick(); ds4_neutral(); idle("expired");
    assert(gp_start_target(GP_DS4,GP_ANALOG,NULL,0));
    assert(gp_report((int[]){4096,0,0,0,0,0,0},7));
    assert(gp_start(GP_ANALOG,NULL,0)); ds4_neutral(); neutral();
    assert(gp_controller()==GP_X360 && allocated_kind==GP_X360);
    assert(gp_start_target(GP_DS4,GP_ANALOG,NULL,0)); neutral(); ds4_neutral();
    fault=UPDATE; assert(!gp_report((int[]){4096,0,0,0,0,0,0},7)); idle("update");
    fault=OK; gp_stop();
}
int main(void) {
    idle("off");
    gp_tick();
    assert(!sampled[123] && !attempts);
    check_validation();
    check_cleanup();
    check_reports();
    check_mapping();
    check_sensitivity();
    check_stop();
    check_ds4();
    puts("Gamepad tests passed: Xbox and DS4 ABI, controls, axes, lifecycle, ramp, F12 and expiry.");
    return 0;
}
