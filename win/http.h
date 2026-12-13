/* Loopback-only. Only the launcher page, its lifetime event stream, and
   fixed session-protected remap, gamepad, driver and update operations. */
#pragma once
#include <stdint.h>
#include <stdio.h>
#include <string.h>

#define X68_PORT 56868
#define X68_ORIGIN "http://127.0.0.1:56868"
#define X68_HOST "127.0.0.1:56868"
#define MAX_CLIENTS 16
#define EXTRA_HEADERS \
   "Connection: close\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\n" \
   "Cross-Origin-Resource-Policy: same-origin\r\nX-Frame-Options: DENY\r\n" \
   "Content-Security-Policy: frame-ancestors 'none'; base-uri 'none'; form-action 'none'\r\n" \
   "Referrer-Policy: no-referrer\r\n"

typedef struct {
    SOCKET fd;
    int stream;
    int received;
    uint64_t last;
    char buffer[8192];
} X68Client;
static X68Client clients[MAX_CLIENTS];

static int send_bytes(SOCKET fd, const char *data, int n) {
    while (n > 0) {
        int sent = send(fd,data,n,0);
        if (sent <= 0) return 0;
        data += sent;
        n -= sent;
    }
    return 1;
}

static int send_text(SOCKET fd, const char *text) {
    return send_bytes(fd, text, (int)strlen(text));
}

static void finish_client(X68Client *c) {
    closesocket(c->fd);
    c->fd = INVALID_SOCKET;
    c->stream = 0;
}

static int exact_header(const char *data, const char *name, const char *value) {
    const char *found = NULL;
    size_t key = strlen(name);
    const char *p = data;
    while ((p = strstr(p,"\r\n")) != NULL) {
        p += 2;
        if (!strncmp(p,"\r\n",2)) break;
        if (!_strnicmp(p,name,key) && p[key] == ':') {
            if (found) return 0;
            p += key + 1;
            p += strspn(p, " \t");
            found = p;
        }
    }
    size_t n = strlen(value);
    return found && !_strnicmp(found, value, n) && !strncmp(found+n,"\r\n",2);
}

#include "padroute.h"
#include "updateroute.h"
#include "hostactions.h"
#include "mouseactions.h"
#include "workspace-native.h"

static int route(X68Client *c, const char *page, int bytes) {
    const char *r = c->buffer;
    if (exact_header(r, "Host", X68_HOST)) {
        if (!strncmp(r,"POST /workspace HTTP/1.1\r\n",sizeof("POST /workspace HTTP/1.1\r\n")-1) &&
            session_ok(r)) return workspace_dispatch(c->fd,r);
        if (!strncmp(r,"POST /mouse-actions HTTP/1.1\r\n",sizeof("POST /mouse-actions HTTP/1.1\r\n")-1) &&
            session_ok(r)) return workspace_start_blocked(r)?workspace_pause_response(c->fd):ma_dispatch(c->fd,r);
        if (!strncmp(r,"POST /actions HTTP/1.1\r\n",sizeof("POST /actions HTTP/1.1\r\n")-1) &&
            session_ok(r)) {
            if(workspace_start_blocked(r))return workspace_pause_response(c->fd);
            if(ma_stop())return ha_dispatch(c->fd,r);
            /* Never start keyboard remaps while a failed mouse-thread stop
               could still have an input edge pending. Reopen the app. */
            send_text(c->fd,"HTTP/1.1 503 Service Unavailable\r\n" EXTRA_HEADERS
                "Content-Type: application/json\r\nContent-Length: 46\r\n\r\n"
                "{\"ok\":false,\"active\":false,\"status\":\"blocked\"}");
            return 0;
        }
        if (!strncmp(r,"POST /update HTTP/1.1\r\n",sizeof("POST /update HTTP/1.1\r\n")-1) &&
            session_ok(r)) { ma_stop(); return update_dispatch(c->fd,r); }
        if (!strncmp(r,"POST /pad HTTP/1.1\r\n",sizeof("POST /pad HTTP/1.1\r\n")-1) &&
            session_ok(r)) return workspace_start_blocked(r)?workspace_pause_response(c->fd):pad_dispatch(c->fd,r);
        if (!strncmp(r,"GET /update-ready HTTP/1.1\r\n",sizeof("GET /update-ready HTTP/1.1\r\n")-1) &&
            exact_header(r,"Sec-Fetch-Site","same-origin")) {
            char body[80],head[800];
            int n=snprintf(body,sizeof body,"{\"version\":\"%u.%u.%u\"}",
                update_version[0],update_version[1],update_version[2]);
            int len=snprintf(head,sizeof head,"HTTP/1.1 200 OK\r\n" EXTRA_HEADERS
                "Content-Type: application/json\r\nContent-Length: %d\r\n\r\n%s",n,body);
            if(n>0 && n<(int)sizeof body && len>0 && len<(int)sizeof head)send_bytes(c->fd,head,len);
            return 0;
        }
        if (!strncmp(r, "GET / HTTP/1.1\r\n", sizeof("GET / HTTP/1.1\r\n")-1)) {
            char head[768];
            int len = snprintf(head, sizeof head,
                "HTTP/1.1 200 OK\r\n" EXTRA_HEADERS
                "Content-Type: text/html; charset=utf-8\r\nContent-Length: %d\r\n\r\n",bytes);
            if (len>0 && len<(int)sizeof head && send_bytes(c->fd,head,len))
                {
                    const char *at = NULL;
                    for (int i=0;i+32<=bytes;i++) {
                        if (page[i]=='_' && !memcmp(page+i,"__ATTACKTING_SESSION_TOKEN_000__",32)) {
                            at=page+i; break;
                        }
                    }
                    if (at) {
                        send_bytes(c->fd,page,(int)(at-page));
                        send_bytes(c->fd,gp_token,32);
                        send_bytes(c->fd,at+32,bytes-(int)(at-page)-32);
                    }
                }
            return 0;
        }
        if (!strncmp(r, "GET /lifetime HTTP/1.1\r\n", sizeof("GET /lifetime HTTP/1.1\r\n")-1) &&
            (exact_header(r,"Sec-Fetch-Site","same-origin") || exact_header(r,"Origin",X68_ORIGIN))) {
            return send_text(c->fd,"HTTP/1.1 200 OK\r\n" EXTRA_HEADERS
                "Content-Type: text/event-stream\r\n\r\nretry: 750\n: open\n\n");
        }
    }
    send_text(c->fd, "HTTP/1.1 404 Not Found\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
    return 0;
}

static void accept_client(SOCKET server, uint64_t now) {
    SOCKET fd = accept(server,NULL,NULL);
    if (fd == INVALID_SOCKET) return;
    for (int i=0;i<MAX_CLIENTS;i++) {
        if (clients[i].fd != INVALID_SOCKET) continue;
        socket_timeout(fd);
        int immediate=1;
        setsockopt(fd,IPPROTO_TCP,TCP_NODELAY,(char*)&immediate,sizeof immediate);
        clients[i].fd = fd;
        clients[i].stream = 0;
        clients[i].received = 0;
        clients[i].last = now;
        return;
    }
    closesocket(fd);
}

static int serve(SOCKET server, const char *page, int bytes) {
    uint64_t deadline = ticks() + 60000;
    int seen = 0, timer = 0;
    for (int i=0;i<MAX_CLIENTS;i++) clients[i].fd = INVALID_SOCKET;
    while (1) {
        fd_set reads;
        FD_ZERO(&reads);
        FD_SET(server,&reads);
        SOCKET top = server;
        for (int i=0;i<MAX_CLIENTS;i++) {
            SOCKET fd = clients[i].fd;
            if (fd == INVALID_SOCKET) continue;
            FD_SET(fd,&reads);
            if (fd > top) top=fd;
        }
        gp_tick();
        ha_tick(ticks());
        int active=gp_mode()!=0 || ha_count || ma_active();
        if(active && !timer) timer=timeBeginPeriod(1)==TIMERR_NOERROR;
        if(!active && timer){timeEndPeriod(1);timer=0;}
        struct timeval timeout = {0,active ? 5000:workspace_ui_active()?16000:400000};
        if (select((int)top+1,&reads,NULL,NULL,&timeout)==SOCKET_ERROR) break;
        uint64_t now=ticks();
        int live=0;
        for (int i=0;i<MAX_CLIENTS;i++) {
            X68Client *c=&clients[i];
            if (c->fd==INVALID_SOCKET) continue;
            if (FD_ISSET(c->fd,&reads)) {
                if (c->stream) {
                    finish_client(c);
                    continue;
                }
                int n = recv(c->fd, c->buffer+c->received, (int)sizeof c->buffer-c->received-1, 0);
                if (n<=0) { finish_client(c); continue; }
                c->received += n;
                c->buffer[c->received]='\0';
                if (strstr(c->buffer,"\r\n\r\n")) {
                    int status=route(c,page,bytes);
                    if (!status) { finish_client(c); continue; }
                    c->stream=status==1;
                    c->received=0;
                    c->last=now;
                } else if (c->received==(int)sizeof c->buffer-1) {
                    finish_client(c);
                    continue;
                }
            }
            if (now-c->last >= (c->stream && (gp_mode()==2 || ha_count || ma_active() || workspace_pulse()) ? 1300u:5000u)) {
                if (!c->stream || !send_text(c->fd,(gp_mode()==2 || ha_count || ma_active() || workspace_pulse())?"event: padpulse\ndata: 1\n\n":": keep\n\n")) {
                    finish_client(c);
                    continue;
                }
                c->last=now;
            }
            if (c->stream) live=1;
        }
        if (live) {
            seen=1;
            deadline=now+5000;
        }
        if (!live && seen && gp_mode()) gp_stop();
        if (!live && ha_count) ha_stop("off");
        if (!live) ma_stop();
        workspace_tick(now,live || !seen);
        if (workspace_quit) break;
        if (update_restart_pending) break;
        if (!live && now>=deadline) break;
        if (FD_ISSET(server,&reads)) accept_client(server,now);
    }
    ma_stop();
    workspace_shutdown();
    for (int i=0;i<MAX_CLIENTS;i++) if (clients[i].fd!=INVALID_SOCKET) finish_client(&clients[i]);
    if (timer) timeEndPeriod(1);
    return seen;
}
