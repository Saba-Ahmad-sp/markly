@AGENTS.md

# Claude Code notes

Everything above is shared with other coding tools. Below are notes for Claude Code only.

## How to work in this repo

- **One milestone per session.** Start with `/milestone M<n>`, which reads that milestone from PLAN.md, plans, builds and verifies. Suggest `/clear` before the next milestone.
- **Plan before editing** for anything touching more than 2 files, the schema, auth or the extraction pipeline. Present the plan and wait for the owner's approval.
- **Verify, don't assume.** Run the commands in "Definition of done" and paste the real result. For UI work, look at the page in the browser on every size in PLAN.md §9a (phone, tablet, laptop, desktop; light and dark) before saying it's done.
- **Review before reporting done.** Run the `reviewer` subagent on the files you changed. For any UI change, also run the `design-reviewer` subagent.
- **The owner is learning senior workflows.** When you make a non-obvious engineering choice, explain it in one or two plain sentences.

## Tools and skills

- UI work: load the `frontend-design` skill first, and follow PLAN.md §9 ("light table") over any generic default.
- Library docs: check the installed package's types or official docs. Versions in PLAN.md §5 were verified on 2026-12-10.
- Never use online publishing tools (artifacts, docs, gists): the owner's office must not see this project. They are denied in `.claude/settings.json`; keep it that way. Web search and fetching docs are fine.

## Environment

- Windows 11, PowerShell + Git Bash, Node 24, pnpm 11. No Docker: the database is the Supabase cloud dev project.
- Repo path: `P:\New folder` (contains a space; it may be renamed to `P:\Markly` later). Always quote paths in commands.
