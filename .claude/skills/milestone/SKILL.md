---
description: Run one PLAN.md milestone end to end (plan, build, verify, review). Usage /milestone M3
argument-hint: [milestone-id e.g. M3]
disable-model-invocation: true
---

Work on milestone **$0** from PLAN.md.

1. **Load context.** Read the `### $0` section in PLAN.md §10 and every PLAN.md section it references. Read AGENTS.md. Look at the existing code it touches. Do not edit anything yet.
2. **Check prerequisites.** Are the earlier milestones done (checked)? Are any PLAN.md §12 open questions blocking this milestone? If something blocks, stop and ask.
3. **Plan.** Write a short plan:
   - the files to create or change
   - the order of the work
   - the tests that prove each "Done when" item
   - any new dependency, and why
   - risks
   Ask the owner to approve the plan. Wait for that approval.
4. **Build in small steps.** After each step, run `pnpm typecheck && pnpm lint && pnpm test` and fix failures before moving on. Write tests alongside the code, not at the end.
5. **Verify.** Go through every "Done when" item and prove each one: show command output. For UI, look at it on all 5 sizes from PLAN.md §9a (phone, large phone, tablet, laptop, desktop) in light and dark mode, and run the Playwright device projects.
6. **Review.** Run the `reviewer` subagent on the changed files, and the `design-reviewer` subagent if the UI changed. Fix the real findings.
7. **Update PLAN.md.** Tick the milestone, and add decision-log rows for anything that changed.
8. **Report** in plain language:
   - what was built
   - proof for each "Done when" item
   - anything skipped or still failing, stated honestly
   - what the owner should look at
   - the next milestone

   Commit the milestone with a clear message (`feat(M3): …`) once everything is verified, push if a remote exists, and suggest `/clear` before the next milestone.
