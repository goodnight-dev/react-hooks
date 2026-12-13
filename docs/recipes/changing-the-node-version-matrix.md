# Recipe: changing the Node version matrix

CI's `check` job runs once for each Node version in its matrix, and
each run reports a status check named `check (node <version>)`. The
`default branch` ruleset requires those checks **by name**, beside the
`workflows` check, so the matrix and the ruleset change together:
change one without the other and they fall out of step.

The matrix tests every Node LTS line the package supports, and its
oldest version is the floor, `engines.node`. A line joins when it
enters LTS and leaves at its end of life; the dates are in Node's
[release schedule](https://github.com/nodejs/release#release-schedule).

## The gotcha

Remove a version from the matrix while the ruleset still requires its
check, and GitHub waits for a status that no job will ever report: the
pull request shows the check as **Expected** and cannot merge. The
ruleset has no bypass, so nothing merges until that check comes out of
the ruleset. The other way round, a version added to the matrix runs
on every pull request but holds none of them until its check is
required too.

## Steps

1. Edit the matrix in `.github/workflows/ci.yml`:

   ```yaml
   matrix:
     node: [24, 26]
   ```

2. Look the ruleset's id up by name rather than hardcoding it (the id
   changes if the ruleset is ever recreated):

   ```sh
   RULESET_ID=$(gh api repos/goodnight-dev/react-hooks/rulesets \
     --jq '.[] | select(.name == "default branch") | .id')
   ```

3. Read the ruleset, rewrite its `check (node …)` contexts, and write
   it back, in one pipeline. Going through the live ruleset keeps
   every other rule with its conditions and bypass list, and the
   filter replaces only the `check (node …)` contexts, so `workflows`
   stays required. Each check names `integration_id` 15368, GitHub
   Actions, so no other app can report it:

   ```sh
   gh api repos/goodnight-dev/react-hooks/rulesets/"$RULESET_ID" \
     | jq '{
         name, target, enforcement, conditions, bypass_actors,
         rules: (.rules | map(
           if .type == "required_status_checks"
           then .parameters.required_status_checks |= (
             map(select(.context | startswith("check (node ") | not)) + [
               {context: "check (node 24)", integration_id: 15368},
               {context: "check (node 26)", integration_id: 15368}
             ]
           )
           else . end
         ))
       }' \
     | gh api --method PUT \
       repos/goodnight-dev/react-hooks/rulesets/"$RULESET_ID" --input -
   ```

   To see the result before writing it, run the pipeline without its
   last command.

4. Confirm that the required checks are one `check (node …)` for each
   version in the matrix, and `workflows`:

   ```sh
   gh api repos/goodnight-dev/react-hooks/rulesets/"$RULESET_ID" \
     | jq -c '.rules[] | select(.type == "required_status_checks")
              | .parameters.required_status_checks'
   ```

5. If the change moves the oldest version, move the floor to match:
   `engines.node` in `package.json`. The floor is also stated in
   prose, in the README's and CONTRIBUTING's "Development" sections,
   and as the example environment in the bug report template
   (`.github/ISSUE_TEMPLATE/bug_report.yml`).

   tsdown takes its build target from `engines.node` (its output says
   `target: node24.0.0`), so a new floor can change what it emits.
   Build before and after, and compare the two `dist` folders: a
   difference is a change for consumers, and the changeset says what
   it is.

   A floor raise is a breaking change for anyone on the dropped
   version. Below 1.0.0 it ships as a minor. From 1.0.0, dropping a
   line after its end of life is a minor, and dropping a line that is
   still supported is a major.

## Order

The ruleset has no bypass, so the order of the two changes decides
whether the matrix pull request can merge:

- **Removing a version:** take its check out of the ruleset (steps 2
  to 4) just before you merge the matrix change. The pull request
  never reports the removed check, so it stays blocked while the
  ruleset still requires it.
- **Adding a version:** merge the matrix change first, then add the
  new check. Added earlier, it would hold every open pull request
  whose CI does not run that version yet.

## What the matrix does not move

`.nvmrc` and the Release and Docs workflows pin one version, the
newest LTS line (26), not the floor, and move only when a newer line
enters LTS. Keep the Release workflow there in particular: npm's
trusted publishing needs npm 11.5.1 or later, which the npm bundled
with every Node 26 release meets, and the job publishes with that npm
rather than installing one.
