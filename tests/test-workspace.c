/* Runs the real desktop command parser and ownership/lease state on Linux. */
#define ATTACKTING_UPDATE_TEST
#include "test-bridge.c"

static const char *owner_a="aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
static const char *owner_b="bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
static WorkspaceCommand parsed(const char *command) {
    WorkspaceCommand out;assert(ws_parse(command,&out));return out;
}
static void apply(WorkspaceState *state,const char *command,uint64_t now) {
    WorkspaceCommand out=parsed(command);assert(ws_apply(state,&out,now));
}
static void resume(WorkspaceState *state,uint64_t now) {
    char command[40];snprintf(command,sizeof command,"resume;%u",state->sequence);apply(state,command,now);
}
static void no_actionable_events(const WorkspaceState *state) {
    for(int i=0;i<state->event_count;i++)assert(state->events[i].type!=WS_EVENT_PROFILE && state->events[i].type!=WS_EVENT_DPI);
}
static void request(char *out,size_t capacity,const char *headers,const char *body) {
    int length=snprintf(out,capacity,"POST /workspace HTTP/1.1\r\nHost: " X68_HOST "\r\nOrigin: " X68_ORIGIN "\r\nSec-Fetch-Site: same-origin\r\nContent-Length: 0\r\nX-Attackting: %s\r\nX-Workspace-Owner: %s\r\nX-Workspace: claim\r\n%s\r\n%s",gp_token,owner_a,headers,body);
    assert(length>0 && length<(int)capacity);
}
int main(void) {
    WorkspaceCommand out;
    assert(ws_parse("claim",&out) && out.kind==WS_CLAIM);
    assert(ws_parse("foreground",&out) && out.kind==WS_FOREGROUND);
    assert(ws_parse("quit",&out) && out.kind==WS_QUIT);
    assert(ws_parse("overlay;1,60,20,0",&out));
    assert(ws_parse("overlay;0,160,100,3",&out));
    const char *invalid[]={"","claim;","resume","resume;","resume;-1","resume;01","resume;1000000001","status;-1","status;01","status;1000000001","status;9999999999999999999999999999999","overlay;1,59,100,0","overlay;1,100,0,0","overlay;1,100,85,4","overlay;2,100,85,3","overlay;1,100,85,3;","watch;2","watch;+1","roster;1,0","roster;0,40","roster;1,1;41","roster;1,0;","roster;1,0;0","roster;1,0;00","roster;1,0;0a","roster;1,0;7f","roster;1,0;c080","roster;1,0;eda080","roster;1,0;f4908080","roster;1,0;e280ae","roster;1,0;ff","roster;1,0;e282","dpi;1,0;49","dpi;1,0;60001","dpi;1,0;800;","dpi;1,8;50;100;200;400;800;1600;3200;6400;12800"};
    for(size_t i=0;i<sizeof invalid/sizeof *invalid;i++)assert(!ws_parse(invalid[i],&out));
    assert(ws_parse("roster;4,1;4461696c79;47616d6520f09f8eae",&out));
    assert(out.count==2 && out.active==1 && !strcmp(out.names[0],"Daily"));
    assert(ws_parse("roster;5,40",&out) && !out.count);
    assert(ws_parse("dpi;9,2;400;800;1600;3200",&out) && out.stages[2]==1600);
    char long_name[256]="roster;1,0;";
    for(int i=0;i<65;i++)strcat(long_name,"41");
    assert(!ws_parse(long_name,&out));

    WorkspaceState state;ws_defaults(&state);
    assert(!state.overlay.enabled && !state.lease && !state.owner[0]);
    assert(!ws_authorize(&state,owner_a,0,100));
    assert(!ws_authorize(&state,"ABC",1,100));
    assert(ws_authorize(&state,owner_a,1,100)==1);apply(&state,"claim",100);
    assert(ws_authorize(&state,owner_b,1,101)==-1);
    assert(ws_authorize(&state,owner_b,0,101)==-1);
    assert(ws_authorize(&state,owner_a,0,101)==1);
    apply(&state,"roster;1,0;416c706861;42657461",102);
    apply(&state,"dpi;2,0;800;1600",103);
    assert(ws_event(&state,WS_EVENT_PROFILE,1,1));
    assert(ws_event(&state,WS_EVENT_DPI,1,2));
    char delayed_resume[40];snprintf(delayed_resume,sizeof delayed_resume,"resume;%u",state.sequence);
    uint32_t previous=state.sequence;apply(&state,"pause",104);
    assert(state.paused && !state.watch && !state.overlay.enabled);no_actionable_events(&state);
    assert(state.sequence>previous);
    out=parsed(delayed_resume);assert(!ws_apply(&state,&out,105));assert(state.paused);
    snprintf(delayed_resume,sizeof delayed_resume,"resume;%u",state.sequence);
    ws_ack(&state,state.sequence);ws_pause_state(&state);
    out=parsed(delayed_resume);assert(!ws_apply(&state,&out,105));assert(state.paused);
    out=parsed("watch;1");assert(!ws_apply(&state,&out,105));
    out=parsed("overlay;1,100,85,3");assert(!ws_apply(&state,&out,105));
    resume(&state,106);apply(&state,"watch;1",107);apply(&state,"overlay;1,120,65,1",108);
    assert(state.watch && state.overlay.enabled && state.overlay.scale==120);
    out=parsed("resume;0");assert(!ws_apply(&state,&out,109));
    out=parsed("status;1000000000");assert(!ws_apply(&state,&out,109));
    assert(ws_event(&state,WS_EVENT_PROFILE,0,1));
    assert(!ws_expire(&state,6107));assert(ws_expire(&state,6108));
    assert(!state.lease && !state.owner[0] && state.paused);no_actionable_events(&state);
    uint32_t expired_sequence=state.sequence;
    assert(ws_authorize(&state,owner_b,1,6110));apply(&state,"claim",6110);
    assert(!state.paused && !state.event_count && !state.count && !state.dpi_count && state.sequence==expired_sequence);
    out=parsed(delayed_resume);assert(!ws_apply(&state,&out,6111));
    assert(!strcmp(state.owner,owner_b));
    for(int i=0;i<WS_EVENTS;i++)assert(ws_event(&state,WS_EVENT_PROFILE,0,1));
    assert(!ws_event(&state,WS_EVENT_DPI,0,1));assert(state.paused);no_actionable_events(&state);
    previous=state.sequence;ws_ack(&state,previous);assert(!state.event_count);
    resume(&state,6120);assert(ws_event(&state,WS_EVENT_DPI,0,1));apply(&state,"stop",6121);
    assert(!state.lease && !state.owner[0]);no_actionable_events(&state);

    assert(init_session());char raw[8192],value[6144],owner[33];
    request(raw,sizeof raw,"","");assert(session_ok(raw));assert(ws_command_header(raw,value));assert(!strcmp(value,"claim"));assert(ws_owner_header(raw,owner));
    request(raw,sizeof raw,"X-Workspace: status;0\r\n","");assert(!ws_command_header(raw,value));
    request(raw,sizeof raw,"x-workspace-owner: bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb\r\n","");assert(!ws_owner_header(raw,owner));
    request(raw,sizeof raw,"", "x");assert(!session_ok(raw));
    request(raw,sizeof raw,"Transfer-Encoding: chunked\r\n","");assert(!session_ok(raw));
    request(raw,sizeof raw,"Origin: https://example.com\r\n","");assert(!session_ok(raw));
    request(raw,sizeof raw,"Content-Length: 1\r\n","");assert(!session_ok(raw));
    /* Pause/F12/lease loss must reject requests queued by an earlier UI state. */
    ws_defaults(&workspace);
    request(raw,sizeof raw,"X-Actions: start;65:66\r\n","");assert(!workspace_start_blocked(raw));
    workspace.paused=1;assert(workspace_start_blocked(raw));
    request(raw,sizeof raw,"X-Mouse-Actions: start;4:65\r\n","");assert(workspace_start_blocked(raw));
    const char *pad_outputs[]={"X-Pad: 1\r\n","X-Pad: 2\r\n","X-Pad: 3,0,0,0,0,0,0,0\r\n","X-Pad: 9\r\n","X-Pad: 10\r\n"};
    for(size_t i=0;i<sizeof pad_outputs/sizeof *pad_outputs;i++){request(raw,sizeof raw,pad_outputs[i],"");assert(workspace_start_blocked(raw));}
    const char *cleanup[]={"X-Actions: stop\r\n","X-Actions: ping\r\n","X-Mouse-Actions: stop\r\n","X-Pad: 0\r\n","X-Pad: 4\r\n","X-Pad: 5\r\n"};
    for(size_t i=0;i<sizeof cleanup/sizeof *cleanup;i++){request(raw,sizeof raw,cleanup[i],"");assert(!workspace_start_blocked(raw));}
    workspace.paused=0;workspace.lease=ticks()-1;
    request(raw,sizeof raw,"X-Pad: 1\r\n","");assert(workspace_start_blocked(raw));
    workspace.lease=ticks()+WS_LEASE;assert(!workspace_start_blocked(raw));
    ws_defaults(&workspace);
    /* Hardware-only game automation still needs the short F12 safety poll. */
    workspace_started=1;workspace.lease=ticks()+WS_LEASE;
    assert(!workspace_ui_active());
    workspace.watch=1;assert(workspace_ui_active());
    workspace.paused=1;assert(!workspace_ui_active());
    workspace_started=0;ws_defaults(&workspace);
    char quoted[80];assert(ws_json_string(quoted,sizeof quoted,"quote\"slash\\\n"));assert(!strcmp(quoted,"\"quote\\\"slash\\\\\\u000a\""));
    assert(!ws_json_string(quoted,3,"a"));
    puts("workspace commands, owner leases, event cleanup and HTTP guards passed");
    return 0;
}
