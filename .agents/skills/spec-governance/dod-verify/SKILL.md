---
name: dod-verify
description: |
  Verify DoD v1 compliance for task files using the mechanical verification script. Ensures all tasks meet Definition of Done standards before marking complete.
---

# dod-verify

## Purpose

Verify DoD v1 compliance for task files using the mechanical verification script. Ensures all tasks meet Definition of Done standards before marking complete.

## When to Use

- Before marking a task as complete
- During PR review to validate task documentation
- When creating new tasks to verify template compliance
- Batch verification of multiple task files in a directory

## Inputs

- `task_file`: Path to task file (.md) or directory containing task files (required)
- `dry_run`: `true|false` - Output results without setting exit code (default: `false`)
- `skip_checks`: Comma-separated list of checks to skip (optional)
  - Available checks: `task-type`, `frontend-delivery`, `real-evidence`, `empty-class`

## Execution Contract

### Single File Verification
```bash
src/web/scripts/verify-dod.sh <task-file>
```

### Batch Verification (Directory)
```bash
src/web/scripts/verify-dod.sh <directory>
```

### Dry-Run Mode
```bash
src/web/scripts/verify-dod.sh --dry-run <task-file>
```

### Skip Specific Checks
```bash
src/web/scripts/verify-dod.sh --skip-checks=empty-class <task-file>
```

## Verification Checks

### Check 1: Task Type Annotation
- **Requirement**: Task must be annotated with one of: `[后端]`, `[前端]`, `[纵向切片]`
- **Detection**: Reads from YAML frontmatter `task_type` field or markdown content
- **Exit Code**: 1 if failed

### Check 2: Frontend Delivery (Vertical Slice Only)
- **Requirement**: Vertical slice tasks must include frontend files (`src/web/` path)
- **Detection**: Searches for `src/web/` in task file
- **Exit Code**: 2 if failed

### Check 3: Real User Path Evidence (Vertical Slice Only)
- **Requirement**: Vertical slice tasks must include E2E test evidence
- **Detection**: Searches for `test:gate`, `test-reports/web/runs`, `playwright-report`, or `E2E.*通过`
- **Exit Code**: 3 if failed

### Check 4: Empty Class Placeholder
- **Requirement**: No empty class placeholders (excludes abstract classes and interfaces)
- **Detection**: Scans backend files for `public class ClassName { }` pattern
- **Exit Code**: 4 if failed

## Outputs

### Success (Exit Code 0)
```
========================================
DoD v1 Verification
========================================
Task file: docs/07-stories/epic-X/story-001.md
Dry-run: false
Skip checks: none
========================================

Checking task type annotation... ✓ PASSED (Found: 纵向切片)
Checking vertical slice frontend delivery... ✓ PASSED
Checking vertical slice real user path evidence... ✓ PASSED
Checking for empty class placeholders... ✓ PASSED

========================================
✓ DoD v1 Verification PASSED
========================================
```

### Failure (Exit Code 1-4)
```
========================================
DoD v1 Verification
========================================
Task file: docs/07-stories/epic-X/story-001.md
Dry-run: false
Skip checks: none
========================================

Checking task type annotation... ✗ FAILED
Error: Task type not annotated. Must be one of: [后端], [前端], [纵向切片]

========================================
✗ DoD v1 Verification FAILED (exit code: 1)
========================================
```

### Audit Log
All verification results are logged to `test-reports/dod-audit.log` in JSON format:
```json
{
  "timestamp": "2026-03-09T12:44:37+08:00",
  "user": "ai-agent",
  "task_file": "docs/07-stories/epic-X/story-001.md",
  "checks": {
    "task_type": "passed",
    "frontend_delivery": "passed",
    "real_evidence": "passed",
    "empty_class": "passed"
  },
  "result": "passed",
  "exit_code": 0
}
```

## Exit Codes

- `0`: Verification passed
- `1`: Task type not annotated
- `2`: Vertical slice missing frontend delivery
- `3`: Vertical slice missing real user path evidence
- `4`: Empty class placeholder pattern detected
- `5`: Invalid input or file not found

## Must Do

- Always run verification before marking a task as complete
- Review audit log for historical verification results
- Fix all failed checks before proceeding
- Use `--dry-run` for exploratory verification without affecting exit codes

## Must Not

- Do not skip checks without documenting the reason
- Do not modify task files to bypass verification
- Do not ignore verification failures
- Do not use verification as a substitute for actual testing

## Examples

### Example 1: Verify Single Task
```bash
# Verify a single task file
src/web/scripts/verify-dod.sh docs/07-stories/governance/epic-GOVERNANCE-AI-DEV/story-gov-001-dod-v1.md

# Expected output: PASSED or FAILED with specific error messages
```

### Example 2: Batch Verify Directory
```bash
# Verify all tasks in an epic directory
src/web/scripts/verify-dod.sh docs/07-stories/governance/epic-GOVERNANCE-AI-DEV/

# Expected output: Individual verification results for each .md file
```

### Example 3: Dry-Run Verification
```bash
# Check compliance without affecting exit code
src/web/scripts/verify-dod.sh --dry-run docs/07-stories/epic-X/story-001.md

# Expected output: Verification results + "Dry-run mode: Would exit with code X"
```

### Example 4: Skip Specific Checks
```bash
# Skip empty class check (useful during development)
src/web/scripts/verify-dod.sh --skip-checks=empty-class docs/07-stories/epic-X/story-001.md

# Expected output: All checks except empty-class
```

## Integration with Workflow

### Before Marking Task Complete
```bash
# 1. Run verification
src/web/scripts/verify-dod.sh docs/07-stories/epic-X/story-001.md

# 2. If failed, fix issues and re-verify
# 3. If passed, mark task as complete
```

### In CI/CD Pipeline
```yaml
# GitHub Actions example
- name: Verify DoD compliance
  run: |
    for file in $(git diff --name-only origin/main...HEAD | grep 'docs/07-stories/.*\.md'); do
      src/web/scripts/verify-dod.sh "$file"
    done
```

## Related Documentation

- **DoD v1 Standard**: `docs2/handbook/standards/dod-v1.md`
- **Task Template**: `docs2/handbook/workflows/w1-dod-v2/templates/task.v1.md`
- **Testing Standards**: `docs2/handbook/standards/testing-standards.md`
- **CI/CD Integration**: `docs2/handbook/workflows/dod-ci-integration.md`
- **AGENTS.md**: Definition of Done section

## Troubleshooting

### Issue: "Task type not annotated"
**Solution**: Add task type to YAML frontmatter or markdown content:
```yaml
---
task_type: [后端|前端|纵向切片]
---
```
Or in markdown:
```markdown
## 任务类型
[纵向切片] - Tenant CRUD 功能
```

### Issue: "Vertical slice missing frontend delivery"
**Solution**: Ensure task file includes frontend file paths:
```markdown
## 改动文件清单

### 前端
- src/web/apps/admin/src/views/tenant/TenantList.vue
- src/web/apps/admin/src/api/tenant.ts
```

### Issue: "Vertical slice missing real user path evidence"
**Solution**: Include E2E test evidence:
```markdown
## 真实用户路径证据
- E2E 测试报告: `test-reports/web/runs/20260309-143022/gate/gate-result.json`
- Playwright HTML 报告: `src/web/apps/admin/playwright-report/index.html`
```

### Issue: "Empty class placeholder pattern detected"
**Solution**: Add actual implementation to empty classes or mark as abstract:
```csharp
// Before (will fail)
public class TenantService
{
}

// After (will pass)
public class TenantService
{
    private readonly ITenantRepository _repository;
    
    public TenantService(ITenantRepository repository)
    {
        _repository = repository;
    }
    
    public async Task<Tenant> GetByIdAsync(Guid id)
    {
        return await _repository.FindAsync(id);
    }
}
```

## Version History

- **v1.0** (2026-03-09): Initial version with 4 verification checks
  - Task type annotation
  - Frontend delivery (vertical slice)
  - Real user path evidence (vertical slice)
  - Empty class placeholder detection
