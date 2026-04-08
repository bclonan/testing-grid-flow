# Secondary And Legacy Reference Guides

This page separates the current primary documentation set from older, narrower, or more historical guides that still contain useful detail.

Use the primary docs first:

- [PLATFORM_HANDBOOK.md](PLATFORM_HANDBOOK.md)
- [CORE_OVERVIEW.md](CORE_OVERVIEW.md)
- [PROJECT_AUDIT_AND_STATUS.md](PROJECT_AUDIT_AND_STATUS.md)
- [ORCHESTRATION_ARCHITECTURE.md](ORCHESTRATION_ARCHITECTURE.md)
- [SESSION_KERNEL_ARCHITECTURE.md](SESSION_KERNEL_ARCHITECTURE.md)
- [GRID_STORAGE_SUBSTRATE.md](GRID_STORAGE_SUBSTRATE.md)
- [GRID_RESEARCH_AND_VALIDATION.md](GRID_RESEARCH_AND_VALIDATION.md)

The docs listed below are still kept because they contain implementation detail, historical rationale, or narrower reference material, but they are not the best first entry points anymore.

## Secondary Engineering References

| File | Current role |
|---|---|
| [ARCHITECTURE_DIAGRAMS.md](ARCHITECTURE_DIAGRAMS.md) | diagram-heavy older architecture reference |
| [ARTIFACTS_GUIDE.md](ARTIFACTS_GUIDE.md) | deeper artifact model explanation |
| [CREATING_ACTIONS.md](CREATING_ACTIONS.md) | older action-extension reference |
| [DATA_MODELS.md](DATA_MODELS.md) | schema-oriented model notes and historical data-model references |
| [EVENTS_SCENARIOS.md](EVENTS_SCENARIOS.md) | event patterns and scenario walkthroughs |
| [SCOPED_SESSIONS.md](SCOPED_SESSIONS.md) | older scoped-session explanation predating the fuller session-kernel docs |
| [SUBSCRIPTIONS_GUIDE.md](SUBSCRIPTIONS_GUIDE.md) | subscription mechanics and older event-stream guidance |
| [MULTI_CHANNEL_SUBSCRIBERS.md](MULTI_CHANNEL_SUBSCRIBERS.md) | multi-subscriber patterns and historical scoped-view notes |
| [OPERATIONS_RUNBOOK.md](OPERATIONS_RUNBOOK.md) | operational notes that supplement, not replace, current setup and readiness docs |
| [CONFIGURATION.md](CONFIGURATION.md) | broader environment/config guide |
| [VM_DEPLOYMENT.md](VM_DEPLOYMENT.md) | VM-oriented deployment guide for environments outside the local Docker flow |

## Historical Or Maintenance Ledgers

| File | Current role |
|---|---|
| [DEPRECATIONS.md](DEPRECATIONS.md) | maintenance ledger of deprecated or discouraged patterns |
| [QUICK_REFERENCE.md](QUICK_REFERENCE.md) | compressed historical quick-reference material |

## How To Use This Set

- Start with the handbook and architecture docs when orienting to the platform.
- Use the secondary references only when you need extra detail on one subsystem.
- Treat the deprecations ledger as a maintenance aid, not as the main architectural description of the system.

Last updated: April 8, 2026
