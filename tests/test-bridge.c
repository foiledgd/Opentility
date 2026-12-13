/* Linux end-to-end test fixture for the Windows launcher's actual loopback
   request parser. Supplies a simulated gamepad API and OS compatibility
   shims. No connection to the real keyboard or Windows is made. */
#define _DEFAULT_SOURCE
#include <arpa/inet.h>
#include <netinet/tcp.h>
#include <unistd.h>
#include <signal.h>
#include <stdlib.h>
#include <strings.h>
#include <sys/time.h>
#include <time.h>
#include <sys/random.h>
#define main run_adapter_tests
#include "test-gamepad.c"
#undef main
typedef int SOCKET;
#define _strnicmp strncasecmp
#define INVALID_SOCKET -1
#define SOCKET_ERROR -1
#define closesocket close
#define TIMERR_NOERROR 0
#define timeBeginPeriod(n) 0
#define timeEndPeriod(n) ((void)0)
#define BCryptGenRandom(x,b,n,f) ((getrandom((b),(n),0)==(n)) ? 0:1)
static uint64_t ticks(void) {
 struct timespec t;
 clock_gettime(CLOCK_MONOTONIC,&t);
 now=(uint64_t)t.tv_sec*1000+t.tv_nsec/1000000;
 return now;
}
static void Sleep(int ms){usleep(ms*1000);}
static void socket_timeout(int fd){(void)fd;}
/* No Windows code runs here. A launch stays pending until the next check. */
static const char *driver_setup(int launch) {
 static int pending,installed;
 if(gp_mode() || (pending && !launch))installed=1;
 if(installed)return "installed";
 if(launch)pending=1;
 return pending?"installing":"absent";
}
/* Simulate refusal at the native confirmation prompt. No file or network
   operations are available to the test bridge. */
#include "../win/updatecheck.h"
static const uint16_t update_version[3]={5,1,0};
static int update_restart_pending;
static unsigned update_restart_calls;
static const char *update_restart(int *ok) {
 ++update_restart_calls;
 *ok=0;
 return "invalid";
}
static const char *update_action(const UpdateRequest *start,int *ok) {
 static int cancelled;
 if(start)cancelled=1;
 *ok=!cancelled;
 return cancelled?"cancelled":"idle";
}
#include "hostactions-mock.h"
#include "mouseactions-mock.h"
#include "../win/http.h"
int bridge_main(int argc,char **argv) {
 signal(SIGPIPE,SIG_IGN);
 assert(argc==2);
 FILE *file=fopen(argv[1],"rb");assert(file);
 fseek(file,0,SEEK_END);int n=ftell(file);rewind(file);
 char *page=malloc(n);assert(page);assert(fread(page,1,n,file)==(size_t)n);fclose(file);
 int fd=socket(AF_INET,SOCK_STREAM,0),one=1;
 setsockopt(fd,SOL_SOCKET,SO_REUSEADDR,&one,sizeof one);
 struct sockaddr_in a={.sin_family=AF_INET,.sin_port=htons(X68_PORT),.sin_addr.s_addr=htonl(INADDR_LOOPBACK)};
 assert(init_session()&&bind(fd,(void*)&a,sizeof a)==0&&listen(fd,12)==0);
 puts("Ready");fflush(stdout);
 int ok=serve(fd,page,n);
 ma_shutdown();gp_stop();close(fd);free(page);
 return ok?0:1;
}
#ifndef ATTACKTING_UPDATE_TEST
int main(int argc,char **argv) {return bridge_main(argc,argv);}
#endif
