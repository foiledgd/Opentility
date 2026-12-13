/* Bounded, platform-independent desktop workspace commands. Names are UTF-8
   hex so header parsing never accepts delimiters from user profile labels. */
#pragma once
#include <stdint.h>
#include <string.h>

enum { WS_PROFILES=40, WS_STAGES=8, WS_LABEL=64, WS_EVENTS=8, WS_LEASE=6000 };
enum { WS_INVALID, WS_STATUS, WS_OVERLAY, WS_ROSTER, WS_DPI, WS_PAUSE,
       WS_RESUME, WS_SHOW, WS_STOP, WS_WATCH, WS_CLAIM, WS_FOREGROUND, WS_QUIT };
enum { WS_EVENT_PROFILE=1, WS_EVENT_DPI, WS_EVENT_PAUSE, WS_EVENT_OVERLAY, WS_EVENT_QUIT };
typedef struct { int enabled,scale,opacity,corner; } WorkspaceOverlay;
typedef struct {
    int kind,count,active,watch; uint32_t revision,ack;
    WorkspaceOverlay overlay; char names[WS_PROFILES][WS_LABEL+1]; int stages[WS_STAGES];
} WorkspaceCommand;
typedef struct { uint32_t seq,revision; int type,index; } WorkspaceEvent;
typedef struct {
    WorkspaceOverlay overlay; int paused,watch,count,active,dpi_count,dpi_active;
    char names[WS_PROFILES][WS_LABEL+1]; int stages[WS_STAGES];
    uint32_t revision,dpi_revision,sequence; uint64_t lease;
    WorkspaceEvent events[WS_EVENTS]; int event_count;
    char owner[33];
} WorkspaceState;

static inline int ws_number(const char **cursor,uint32_t low,uint32_t high,uint32_t *value) {
    const char *p=*cursor,*start=p; uint32_t n=0;
    while(*p>='0' && *p<='9') {
        uint32_t digit=(uint32_t)(*p-'0');
        if(digit>high || n>(high-digit)/10)return 0;
        n=n*10+digit; ++p;
    }
    if(p==start || (p-start>1 && *start=='0') || n<low || n>high)return 0;
    *cursor=p;*value=n;return 1;
}
static inline int ws_separator(const char **cursor,char separator) {
    if(**cursor!=separator)return 0;
    ++*cursor; return 1;
}
static inline int ws_hex_digit(char c) {
    return c>='0'&&c<='9'?c-'0':c>='a'&&c<='f'?c-'a'+10:c>='A'&&c<='F'?c-'A'+10:-1;
}
static inline int ws_utf8(const unsigned char *s) {
    while(*s) {
        unsigned c=*s++; int rest=0; uint32_t cp=0,min=0;
        if(c<128){if(c<32 || c==127)return 0;continue;}
        if(c>=0xc2 && c<=0xdf){rest=1;cp=c&31;min=0x80;}
        else if(c>=0xe0 && c<=0xef){rest=2;cp=c&15;min=0x800;}
        else if(c>=0xf0 && c<=0xf4){rest=3;cp=c&7;min=0x10000;}
        else return 0;
        for(int i=0;i<rest;i++){unsigned b=*s++;if(b<0x80 || b>0xbf)return 0;cp=(cp<<6)|(b&63);}
        if(cp<min || cp>0x10ffff || (cp>=0xd800 && cp<=0xdfff) ||
           (cp>=0x80 && cp<=0x9f) || (cp>=0x202a && cp<=0x202e) || (cp>=0x2066 && cp<=0x2069))return 0;
    }
    return 1;
}
static inline int ws_label(const char **cursor,char name[WS_LABEL+1]) {
    const char *p=*cursor;int n=0;
    while(*p && *p!=';') {
        int a=ws_hex_digit(*p++),b=*p?ws_hex_digit(*p++):-1;
        if(a<0 || b<0 || n==WS_LABEL || !(a|b))return 0;
        name[n++]=(char)((a<<4)|b);
    }
    name[n]=0;
    if(!n || !ws_utf8((const unsigned char*)name))return 0;
    *cursor=p;return 1;
}
static inline int ws_parse(const char *value,WorkspaceCommand *out) {
    WorkspaceCommand result={0};const char *p=value;uint32_t v[4]={0};
    if(!strcmp(p,"claim"))result.kind=WS_CLAIM;
    else if(!strcmp(p,"foreground"))result.kind=WS_FOREGROUND;
    else if(!strcmp(p,"quit"))result.kind=WS_QUIT;
    else if(!strcmp(p,"pause"))result.kind=WS_PAUSE;
    else if(!strcmp(p,"show"))result.kind=WS_SHOW;
    else if(!strcmp(p,"stop"))result.kind=WS_STOP;
    else if(!strncmp(p,"status;",7)||!strncmp(p,"resume;",7)){
        int resume=*p=='r';p+=7;
        if(!ws_number(&p,0,1000000000,&result.ack)||*p)return 0;
        result.kind=resume?WS_RESUME:WS_STATUS;
    } else if(!strncmp(p,"watch;",6)){
        p+=6;if(!ws_number(&p,0,1,v)||*p)return 0;result.watch=(int)v[0];result.kind=WS_WATCH;
    } else if(!strncmp(p,"overlay;",8)){
        p+=8;
        if(!ws_number(&p,0,1,v)||!ws_separator(&p,',')||!ws_number(&p,60,160,v+1)||
           !ws_separator(&p,',')||!ws_number(&p,20,100,v+2)||!ws_separator(&p,',')||
           !ws_number(&p,0,3,v+3)||*p)return 0;
        result.overlay=(WorkspaceOverlay){(int)v[0],(int)v[1],(int)v[2],(int)v[3]};result.kind=WS_OVERLAY;
    } else if(!strncmp(p,"roster;",7)||!strncmp(p,"dpi;",4)){
        int roster=*p=='r';p+=roster?7:4;
        int maximum=roster?WS_PROFILES:WS_STAGES;
        if(!ws_number(&p,1,1000000000,&result.revision)||!ws_separator(&p,',')||
           !ws_number(&p,0,(uint32_t)maximum,v))return 0;
        result.active=(int)v[0];
        while(*p==';'){
            ++p;if(result.count==maximum)return 0;
            if(roster){if(!ws_label(&p,result.names[result.count]))return 0;}
            else {if(!ws_number(&p,50,60000,v))return 0;result.stages[result.count]=(int)v[0];}
            ++result.count;
        }
        if(*p || (result.active!=maximum && result.active>=result.count))return 0;
        result.kind=roster?WS_ROSTER:WS_DPI;
    } else return 0;
    *out=result;return 1;
}
static inline void ws_defaults(WorkspaceState *s) {
    memset(s,0,sizeof *s);s->overlay=(WorkspaceOverlay){0,100,85,3};
    s->active=WS_PROFILES;s->dpi_active=WS_STAGES;
}
static inline int ws_event(WorkspaceState *s,int type,int index,uint32_t revision) {
    int overflow=s->event_count==WS_EVENTS || s->sequence==1000000000;
    if(overflow){s->event_count=0;s->paused=1;s->watch=0;s->overlay.enabled=0;type=WS_EVENT_PAUSE;index=0;revision=0;}
    if(s->sequence==1000000000)s->sequence=0;
    s->events[s->event_count++]=(WorkspaceEvent){++s->sequence,revision,type,index};return !overflow;
}
static inline void ws_ack(WorkspaceState *s,uint32_t seq) {
    int keep=0;for(int i=0;i<s->event_count;i++)if(s->events[i].seq>seq)s->events[keep++]=s->events[i];
    s->event_count=keep;
}
static inline void ws_pause_state(WorkspaceState *s) {
    s->event_count=0;
    s->paused=1;s->watch=0;s->overlay.enabled=0;
    ws_event(s,WS_EVENT_PAUSE,0,0);
}
static inline int ws_apply(WorkspaceState *s,const WorkspaceCommand *c,uint64_t now) {
    if(c->kind==WS_STATUS && c->ack>s->sequence)return 0;
    /* A user gesture may resume only the exact native state it observed. */
    if(c->kind==WS_RESUME && c->ack!=s->sequence)return 0;
    if(s->paused && ((c->kind==WS_OVERLAY && c->overlay.enabled) || (c->kind==WS_WATCH && c->watch)))return 0;
    if(c->kind==WS_STATUS)ws_ack(s,c->ack);
    else if(c->kind==WS_OVERLAY)s->overlay=c->overlay;
    else if(c->kind==WS_WATCH)s->watch=c->watch;
    else if(c->kind==WS_ROSTER){s->revision=c->revision;s->count=c->count;s->active=c->active;memcpy(s->names,c->names,sizeof s->names);}
    else if(c->kind==WS_DPI){s->dpi_revision=c->revision;s->dpi_count=c->count;s->dpi_active=c->active;memcpy(s->stages,c->stages,sizeof s->stages);}
    else if(c->kind==WS_PAUSE)ws_pause_state(s);
    else if(c->kind==WS_RESUME)s->paused=0;
    else if(c->kind==WS_STOP){ws_pause_state(s);s->lease=0;s->owner[0]=0;s->count=s->dpi_count=0;return 1;}
    s->lease=now+WS_LEASE;return 1;
}
static inline int ws_expire(WorkspaceState *s,uint64_t now) {
    if(!s->lease || now<s->lease)return 0;
    ws_pause_state(s);s->lease=0;s->owner[0]=0;s->count=s->dpi_count=0;return 1;
}
static inline int ws_owner_valid(const char *owner) {
    if(strlen(owner)!=32)return 0;
    for(int i=0;i<32;i++)if(!((owner[i]>='0'&&owner[i]<='9')||(owner[i]>='a'&&owner[i]<='f')))return 0;
    return 1;
}
static inline int ws_authorize(WorkspaceState *s,const char *owner,int claim,uint64_t now) {
    if(!ws_owner_valid(owner))return 0;
    int active=s->lease && now<s->lease;
    if(active && strcmp(s->owner,owner))return -1;
    if(!claim && (!active || strcmp(s->owner,owner)))return 0;
    if(claim && !active){uint32_t sequence=s->sequence;ws_defaults(s);s->sequence=sequence;memcpy(s->owner,owner,33);}
    return 1;
}
