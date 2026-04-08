# Architecture Diagrams

> Status: Secondary reference. Start with [PLATFORM_HANDBOOK.md](PLATFORM_HANDBOOK.md) and [ORCHESTRATION_ARCHITECTURE.md](ORCHESTRATION_ARCHITECTURE.md) first. Use this file for extra diagrams and historical visual context.

Visual representations of the Runtime Grid system architecture, data flow, and state management patterns.

## System Architecture

```mermaid
graph TB
    subgraph Client["Client Applications"]
        WebUI["Web UI<br/>React/Vue"]
        MobileApp["Mobile App<br/>React Native"]
        CustomClient["Custom Client<br/>SDK"]
    end
    
    subgraph API["API Layer"]
        Express["Express.js<br/>REST API"]
        WSServer["WebSocket<br/>Server"]
        EventStream["SSE Event<br/>Stream"]
    end
    
    subgraph Runtime["Runtime Engine"]
        WorkflowEngine["Workflow<br/>Engine"]
        StateManager["State<br/>Manager"]
        ArtifactEngine["Artifact<br/>Generator"]
        GridEngine["Grid<br/>Engine"]
    end
    
    subgraph Storage["Storage Layer"]
        PostgreSQL["PostgreSQL<br/>Event Log"]
        Cache["Redis<br/>Sessions/Cache"]
        FileStore["File Storage<br/>Artifacts"]
    end
    
    subgraph External["External Services"]
        PaymentGW["Payment<br/>Gateway"]
        NotifService["Notification<br/>Service"]
        AuthProvider["Auth<br/>Provider"]
    end
    
    Client -->|HTTP/WS| API
    API -->|Query/Command| Runtime
    Runtime -->|Read/Write| Storage
    Runtime -->|Call| External
    Storage -->|Events| Runtime
    API -->|Subscribe| EventStream
    EventStream -->|Events| Client
    
    style Client fill:#e1f5fe
    style API fill:#f3e5f5
    style Runtime fill:#e8f5e9
    style Storage fill:#fff3e0
    style External fill:#fce4ec
```

---

## Workflow State Machine

```mermaid
graph LR
    Init["Initial State<br/>HEAD v1"]
    
    Pending["Awaiting Approval<br/>HEAD v2"]
    Approved["Approved<br/>HEAD v3"]
    Rejected["Rejected<br/>HEAD v4"]
    Revision["Return for Revision<br/>HEAD v5"]
    
    Processing["Payment Processing<br/>HEAD v6"]
    Complete["Completed<br/>HEAD v7"]
    Failed["Failed<br/>HEAD v8"]
    
    Init -->|intent: submit| Pending
    Pending -->|intent: approve| Approved
    Pending -->|intent: reject| Rejected
    Pending -->|intent: escalate| Escalated["Escalated<br/>HEAD v3b"]
    Rejected -->|intent: revise| Revision
    Revision -->|intent: resubmit| Pending
    Escalated -->|intent: approve| Approved
    Approved -->|auto transition| Processing
    Processing -->|success| Complete
    Processing -->|error| Failed
    
    style Init fill:#c8e6c9
    style Pending fill:#fff9c4
    style Approved fill:#81c784
    style Rejected fill:#e57373
    style Processing fill:#81c784
    style Complete fill:#4caf50
    style Failed fill:#d32f2f
```

---

## Intent to HEAD Transition Flow

```mermaid
sequenceDiagram
    actor User
    participant Client as Client App
    participant API as Express API
    participant Handler as Action Handler
    participant Engine as Workflow Engine
    participant DB as PostgreSQL
    participant Events as Event Stream
    
    User->>Client: Click "Approve"
    Client->>API: POST /api/workflows/:id/apply-action<br/>{"action_type": "approve", "payload": {...}}
    
    API->>Handler: Route to action handler
    Handler->>Handler: Validate payload
    Handler->>Engine: Execute approve action
    
    Engine->>DB: Get current HEAD
    DB-->>Engine: HEAD v5
    
    Engine->>Handler: Create new HEAD
    Handler->>DB: INSERT heads (parent: v5)
    DB-->>Handler: HEAD v6
    
    Engine->>Engine: Generate artifacts
    Engine->>DB: INSERT artifacts
    
    Engine->>Events: Emit head_created event
    Events->>Events: Route to subscribers
    
    DB-->>API: Return {success: true, head_id: v6}
    API-->>Client: {success: true, head_id: v6}
    Client->>Client: Update UI
    Client->>Events: Listen for artifact_generated
    Events-->>Client: New artifact: state_summary
    
    User->>+ Client: Sees updated status
```

---

## Event Flow Architecture

```mermaid
graph TB
    subgraph Sources["Event Sources"]
        UserIntent["User Intent:<br/>approval, rejection"]
        System["System Event:<br/>timeout, auto-transition"]
        External["External Event:<br/>payment result"]
    end
    
    EventLog["PostgreSQL Event Log<br/>immutable, ordered"]
    
    subgraph Processing["Processing Layer"]
        EventHandler["Event<br/>Handler"]
        StateTransition["State<br/>Transition<br/>Manager"]
        ArtifactGen["Artifact<br/>Generator"]
    end
    
    subgraph Distribution["Distribution"]
        Subscribers["Event<br/>Subscribers"]
        Webhooks["Webhooks<br/>External"]
        Notifications["Notifications<br/>Email/SMS"]
    end
    
    Sources -->|Append| EventLog
    EventLog -->|Pull| EventHandler
    EventHandler -->|Apply| StateTransition
    StateTransition -->|Generate| ArtifactGen
    ArtifactGen -->|New artifacts| EventLog
    EventLog -->|Subscribe| Subscribers
    EventLog -->|Call| Webhooks
    EventLog -->|Trigger| Notifications
    
    style EventLog fill:#fff3e0,stroke:#ff6f00,stroke-width:3px
    style Sources fill:#e3f2fd
    style Processing fill:#f3e5f5
    style Distribution fill:#fce4ec
```

---

## HEAD DAG (Directed Acyclic Graph)

```mermaid
graph TD
    subgraph Timeline["Timeline - Each HEAD is a commit-like state"]
        H1["HEAD v1<br/>submitted<br/>T+0s"]
        H2["HEAD v2<br/>under review<br/>T+10s"]
        H3a["HEAD v3a<br/>rejected<br/>T+40s"]
        H3b["HEAD v3b<br/>escalated<br/>T+40s"]
        H4["HEAD v4<br/>resubmitted<br/>T+300s"]
        H5["HEAD v5<br/>approved<br/>T+330s"]
        H6["HEAD v6<br/>processing<br/>T+335s"]
        H7["HEAD v7<br/>complete<br/>T+400s"]
    end
    
    H1 -->|parent| H2
    H2 -->|parent<br/>reject| H3a
    H2 -->|parent<br/>escalate| H3b
    H3a -->|parent<br/>resubmit| H4
    H3b -->|parent<br/>approve| H5
    H4 -->|parent<br/>approve| H5
    H5 -->|parent<br/>auto| H6
    H6 -->|parent<br/>success| H7
    
    style H1 fill:#c8e6c9
    style H2 fill:#fff9c4
    style H3a fill:#e57373
    style H3b fill:#fff9c4
    style H4 fill:#fff9c4
    style H5 fill:#81c784
    style H6 fill:#81c784
    style H7 fill:#4caf50
```

---

## Artifact Generation Pipeline

```mermaid
graph LR
    subgraph HEAD["HEAD State"]
        HeadData["HEAD Metadata<br/>workflow_id<br/>state<br/>parent_id"]
    end
    
    subgraph Generators["Artifact Generators"]
        SummaryGen["State Summary<br/>Generator"]
        UIStateGen["UI State<br/>Generator"]
        DecisionGen["Decision Tree<br/>Generator"]
        AuditGen["Audit Trail<br/>Generator"]
    end
    
    subgraph ArtifactDB["Artifacts Table"]
        SA["state_summary<br/>artifact"]
        UA["ui_state<br/>artifact"]
        DA["decision_tree<br/>artifact"]
        AA["audit_trail<br/>artifact"]
    end
    
    subgraph Consumers["Consumers"]
        Dashboard["Dashboard<br/>Widget"]
        Form["Form<br/>UI"]
        Workflow["Workflow<br/>UI"]
        Reports["Reports<br/>Audit"]
    end
    
    HeadData -->|Read| SummaryGen
    HeadData -->|Read| UIStateGen
    HeadData -->|Read| DecisionGen
    HeadData -->|Read| AuditGen
    
    SummaryGen -->|Write| SA
    UIStateGen -->|Write| UA
    DecisionGen -->|Write| DA
    AuditGen -->|Write| AA
    
    SA -->|Fetch| Dashboard
    UA -->|Fetch| Form
    DA -->|Fetch| Workflow
    AA -->|Fetch| Reports
    
    style HEAD fill:#e8f5e9
    style Generators fill:#f3e5f5
    style ArtifactDB fill:#fff3e0
    style Consumers fill:#e1f5fe
```

---

## Subscription and Event Delivery

```mermaid
graph TB
    subgraph Users["Multiple Users"]
        U1["User 1<br/>Manager"]
        U2["User 2<br/>Vendor"]
        U3["User 3<br/>Accountant"]
    end
    
    subgraph Filters["Subscription Filters"]
        F1["Sub1: workflow=abc,<br/>event_types=<br/>state_transition"]
        F2["Sub2: actor=user_2,<br/>event_types=<br/>intent_executed"]
        F3["Sub3: workflow=abc,<br/>all events"]
    end
    
    EventLog["Event Log<br/>(all events)"]
    
    subgraph Matching["Filter Matching<br/>& Routing"]
        Match["Match event<br/>against all<br/>subscriptions"]
    end
    
    subgraph Delivery["Event Delivery"]
        ES1["SSE Stream 1"]
        WS2["WebSocket 2"]
        Poll3["Polling 3"]
    end
    
    NewEvent["New Event"]
    
    U1 -->|Create| F1
    U2 -->|Create| F2
    U3 -->|Create| F3
    
    NewEvent -->|Append| EventLog
    EventLog -->|Stream| Match
    Match -->|U1 matches F1| ES1
    Match -->|U2 matches F2| WS2
    Match -->|U3 matches F3| Poll3
    
    ES1 -->|Deliver| U1
    WS2 -->|Deliver| U2
    Poll3 -->|Deliver| U3
    
    style EventLog fill:#fff3e0,stroke:#ff6f00,stroke-width:2px
    style Match fill:#f3e5f5
    style Delivery fill:#e1f5fe
```

---

## Multi-user Session Isolation

```mermaid
graph TB
    subgraph Workflow["Single Workflow"]
        WF["Workflow abc123<br/>Payment Approval"]
    end
    
    subgraph Sessions["User Sessions"]
        S1["Session sess_1<br/>Manager (User 1)<br/>Role: approver<br/>Permissions: approve,comment"]
        S2["Session sess_2<br/>Vendor (User 2)<br/>Role: vendor<br/>Permissions: comment,revise"]
        S3["Session sess_3<br/>Accountant (User 3)<br/>Role: accountant<br/>Permissions: process_payment"]
    end
    
    subgraph Context["Session Context"]
        C1["form_state: {...}<br/>selections: []<br/>view: approval"]
        C2["form_state: {...}<br/>selections: []<br/>view: vendor_details"]
        C3["form_state: {...}<br/>selections: []<br/>view: payment"]
    end
    
    subgraph Visibility["What Each User Sees"]
        V1["UI State:<br/>Approval buttons<br/>Comment section"]
        V2["UI State:<br/>Submit button<br/>Revise button"]
        V3["UI State:<br/>Payment form<br/>Process button"]
    end
    
    WF -->|Session 1| S1
    WF -->|Session 2| S2
    WF -->|Session 3| S3
    
    S1 -->|Maintains| C1
    S2 -->|Maintains| C2
    S3 -->|Maintains| C3
    
    C1 -->|Determines| V1
    C2 -->|Determines| V2
    C3 -->|Determines| V3
    
    style WF fill:#e8f5e9
    style Sessions fill:#e1f5fe
    style Context fill:#f3e5f5
    style Visibility fill:#fff3e0
```

---

## Error Recovery Flow

```mermaid
graph TD
    Op["User Operation<br/>POST /apply-action"]
    
    Validate["Validate<br/>Payload"]
    ValidOK{Valid?}
    ValidErr["Return 400<br/>Validation Error"]
    
    Execute["Execute<br/>Action"]
    ExecOK{Success?}
    ExecErr["Catch<br/>Error"]
    
    LogError["Log Error<br/>Event"]
    
    Recoverable{Recoverable<br/>Error?}
    
    Retry["Return 503<br/>Retry-After"]
    Fatal["Return 500<br/>Action Failed"]
    
    Success["Create HEAD<br/>Generate Artifacts"]
    Return["Return 200<br/>success: true"]
    
    Op -->|Input| Validate
    Validate --> ValidOK
    ValidOK -->|No| ValidErr -->|ERROR| Client["Client"]
    
    ValidOK -->|Yes| Execute
    Execute --> ExecOK
    ExecOK -->|Yes| Success
    Success --> Return -->|SUCCESS| Client
    
    ExecOK -->|No| ExecErr
    ExecErr -->|Record| LogError
    LogError --> Recoverable
    
    Recoverable -->|Yes<br/>Temp Failure| Retry -->|RETRY| Client
    Recoverable -->|No<br/>Permanent| Fatal -->|ERROR| Client
    
    style Op fill:#e1f5fe
    style Success fill:#c8e6c9
    style Return fill:#4caf50
    style ExecErr fill:#e57373
    style Fatal fill:#d32f2f
    style Client fill:#f3e5f5
```

---

## Data Flow: From Event to UI

```mermaid
graph LR
    subgraph Step1["1. Event Occurs"]
        E["User approves<br/>workflow"]
    end
    
    subgraph Step2["2. Process"]
        E2["intent_executed<br/>event recorded"]
    end
    
    subgraph Step3["3. Generate"]
        G["Artifact generator<br/>creates state_summary"]
    end
    
    subgraph Step4["4. Store"]
        S["Artifacts table<br/>stores result"]
    end
    
    subgraph Step5["5. Notify"]
        N["Event stream emits<br/>artifact_generated"]
    end
    
    subgraph Step6["6. Fetch"]
        F["Client fetches<br/>new artifact"]
    end
    
    subgraph Step7["7. Render"]
        R["UI updates with<br/>new status"]
    end
    
    E -->|Becomes| E2
    E2 -->|Triggers| G
    G -->|Stores| S
    S -->|Signals| N
    N -->|Received by| F
    F -->|Renders| R
    
    style E fill:#e1f5fe
    style E2 fill:#fff9c4
    style G fill:#f3e5f5
    style S fill:#fff3e0
    style N fill:#e1f5fe
    style F fill:#e1f5fe
    style R fill:#c8e6c9
```

---

## Grid System Architecture

```mermaid
graph TB
    subgraph Input["Input"]
        WFData["Workflow<br/>Data"]
    end
    
    subgraph Encoding["Encoding"]
        GridEnc["Grid<br/>Encoder"]
        Dict["Grid<br/>Dictionary"]
        Regions["Grid<br/>Regions"]
    end
    
    subgraph Analysis["Analysis"]
        PathFinding["Path<br/>Finding"]
        Heatmap["Heatmap<br/>Generation"]
        Clustering["Clustering<br/>Algorithm"]
    end
    
    subgraph Output["Output"]
        OP["Grid<br/>Overlay<br/>Artifact"]
    end
    
    subgraph Display["Display"]
        UI["Frontend<br/>Visualization"]
    end
    
    WFData -->|Encode| GridEnc
    GridEnc -->|Uses| Dict
    GridEnc -->|Creates| Regions
    Dict -->|Feeds| Analysis
    Regions -->|Feeds| Analysis
    
    Analysis -->|Computes| OP
    OP -->|Consumed by| UI
    
    style Input fill:#e1f5fe
    style Encoding fill:#f3e5f5
    style Analysis fill:#fff3e0
    style Output fill:#e8f5e9
    style Display fill:#c8e6c9
```

---

## Related Documentation

- [DATA_MODELS.md](./DATA_MODELS.md) - Database schema underlying these flows
- [EVENTS_SCENARIOS.md](./EVENTS_SCENARIOS.md) - Detailed event scenarios
- [SUBSCRIPTIONS_GUIDE.md](./SUBSCRIPTIONS_GUIDE.md) - Subscription architecture
- [ARTIFACTS_GUIDE.md](./ARTIFACTS_GUIDE.md) - Artifact generation

---

Last updated: March 30, 2026
