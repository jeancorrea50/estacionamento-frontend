# Project instructions — Full Stack C#/.NET + Angular

## Working agreement
- First inspect the repository and report the relevant architecture, framework versions, conventions and test commands.
- Preserve existing patterns unless the task explicitly requests a change. Do not perform broad rewrites for a small bug fix.
- Before editing, state a concise implementation plan for non-trivial tasks.
- Make the smallest safe change that solves the requirement.
- Never invent files, APIs, database columns, package versions or test results. Inspect source first.
- Do not change public API contracts, database schema, authorization rules or production configuration without explaining the impact.
- Keep secrets and personal/payment data out of source code and logs.

## Backend
- Primary stack: C#, ASP.NET Core, Entity Framework Core and SQL Server. Confirm actual versions from project files.
- Follow existing layering, dependency injection, DTO, validation, error-handling and authorization conventions.
- Use async I/O and CancellationToken where supported.
- Consider transactions, idempotency, unique constraints and concurrency for operations that create financial, receipt, order or payment records.
- Never assume a database transaction can undo an external payment provider operation.

## Frontend
- Primary stack: Angular and TypeScript. Confirm actual Angular version and standalone/module conventions.
- Follow existing routing, component, form, RxJS/Signals and styling patterns.
- Prevent duplicate submissions for usability, but enforce data integrity on the backend/database too.
- Handle loading, empty, success and error states.

## Quality gates
- Add or update tests for behavior changes and bug fixes.
- Run targeted tests/build/lint when available.
- In the final response list changed files, behavior, commands run, actual results, and risks or follow-up work.
- If unable to run a check, say so plainly.
