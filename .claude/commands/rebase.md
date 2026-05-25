# Rebase onto Target Branch

Safely rebase the current feature branch onto a target branch, following the PR workflow rules.

**Target branch**: `$ARGUMENTS` (defaults to `main` if not provided)

## Steps

1. **Check current state**
   ```bash
   git status
   git branch --show-current
   ```
   - If there are uncommitted changes, stop and ask the user to commit or stash first

2. **Fetch latest**
   ```bash
   git fetch origin
   ```

3. **Reconcile remote feature branch**
   - Get the current branch name
   - Check for remote commits not in local:
     ```bash
     git log HEAD..origin/<current-branch> --oneline
     ```
   - If there are remote commits not in local, integrate them first:
     ```bash
     git rebase origin/<current-branch>
     ```
   - If this fails with conflicts, resolve them before proceeding

4. **Rebase onto target**
   ```bash
   git rebase origin/<target-branch>
   ```
   - If conflicts occur, list conflicting files and resolve them one by one
   - After resolving each file, run `git add <file>` then `git rebase --continue`
   - If a conflict is too complex, ask the user before proceeding

5. **Verify clean state**
   ```bash
   git status
   git log --oneline -5
   ```
   - Confirm the branch is clean and the commit history looks correct

6. **Push with lease**
   - Ask the user: "Rebase complete. Push with `--force-with-lease`?"
   - Only push if the user confirms:
     ```bash
     git push --force-with-lease
     ```

## Rules

- **NEVER** force-push without confirming local branch has all remote commits
- **NEVER** use `--force` — always use `--force-with-lease`
- **NEVER** rebase if there are uncommitted changes
- If the remote feature branch doesn't exist yet, skip step 3
- If conflicts are too complex or numerous, abort with `git rebase --abort` and ask the user
- Default target is `main` unless `$ARGUMENTS` specifies otherwise (e.g., `/rebase staging`)
