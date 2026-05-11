<!--
Copyright 2023 Google LLC

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

      http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.
-->
---
stepsCompleted: ['step-01-init', 'step-02-discovery', 'step-03-success', 'step-04-journeys', 'step-05-domain', 'step-06-innovation', 'step-07-project-type', 'step-08-scoping', 'step-09-functional', 'step-10-nonfunctional', 'step-11-polish']
inputDocuments:
  - /workspaces/ObsidianToGContact/docs/project-overview.md
  - /workspaces/ObsidianToGContact/docs/architecture.md
  - /workspaces/ObsidianToGContact/docs/development-guide.md
  - /workspaces/ObsidianToGContact/docs/deployment-guide.md
  - /workspaces/ObsidianToGContact/docs/source-tree-analysis.md
  - /workspaces/ObsidianToGContact/docs/index.md
documentCounts:
  briefCount: 0
  researchCount: 0
  brainstormingCount: 0
  projectDocsCount: 6
classification:
  projectType: api_backend
  domain: general
  complexity: medium
  projectContext: brownfield
workflowType: 'prd'
---

# Product Requirements Document - ObsidianToGContact

**Author:** Antonin
**Date:** 2026-01-30

## Success Criteria

### User Success

**Zero Data Corruption Promise:**
- Obsidian files remain **byte-identical** after sync (except for `gcontact_id` addition/update in frontmatter)
- Users can confidently run sync without fear of file corruption
- All original formatting preserved: Obsidian links `[[Company]]`, YAML arrays, email formats

**Complete Data Transfer:**
- Every field in the Obsidian file correctly appears in Google Contacts
- Multiple emails, phone numbers, and complex fields all transfer successfully
- Company, Team, Manager, Role, LinkedIn all sync accurately

**The "Aha!" Moment:**
User syncs contacts, opens their Obsidian file, and sees their file is **untouched** (except the `gcontact_id` appearing in frontmatter). Then they check Google Contacts and see **all their data** perfectly synchronized.

### Business Success

**System Trust:**
- Zero corruption incidents after deployment
- System can be run repeatedly without data degradation (idempotent operations)
- Safe for others to adopt without risk of losing data

**Reliability:**
- Users can sync 100+ contacts without manual cleanup needed
- Round-trip sync maintains data integrity through multiple cycles

### Technical Success

**Test Suite Validation:**
- Comprehensive test coverage using provided sample files (Jean-Paul Exemple, Camille Exemple)
- Round-trip integrity tests: `read → parse → sync → write → read` = original file
- Edge case coverage: multiple emails, Obsidian links, YAML arrays, empty vs. populated `gcontact_id`

**Specific Test Scenarios:**
1. **Camille Exemple (empty `gcontact_id`):**
   - First sync: File identical except `gcontact_id` populated
   - Google Contact: All 3 emails, phone, LinkedIn, Company/Team/Manager preserved
   - Second sync: File completely unchanged (idempotent)

2. **Jean-Paul Exemple (has `gcontact_id`):**
   - Sync: File completely unchanged
   - Google Contact: Matches all current data

### Measurable Outcomes

**Data Integrity Metrics:**
- **100%** Obsidian link preservation rate (`[[Company]]` format maintained)
- **100%** YAML frontmatter validity (arrays properly formatted)
- **100%** field extraction accuracy (all contact fields transferred)
- **Zero** manual file repairs needed after sync

**Validation Metrics:**
- All test cases pass with sample files
- No test failures on edge cases (brackets, arrays, multiple values)
- CI/CD test suite catches regressions before deployment

## Product Scope

### MVP - Minimum Viable Product

**Fix Three Core Data Corruption Issues:**

1. **Obsidian Link Preservation**
   - Parse: Extract clean text from `[[Company]]` → "Company" for Google Contacts
   - Write: Restore original `[[Company]]` format when updating markdown
   - Apply to: Company, Team, Manager fields

2. **Frontmatter Array Integrity**
   - Maintain valid YAML structure for arrays (tags, aliases)
   - Preserve proper indentation and formatting
   - Keep all existing frontmatter fields intact
   - Only add/update `gcontact_id` field

3. **Email Normalization**
   - Strip angle brackets: `<email@example.com>` → `email@example.com`
   - Handle multiple emails correctly (comma-separated)
   - Normalize format on write-back for consistency

**Test Suite Implementation:**
- Unit tests for Obsidian link parsing and restoration
- Frontmatter round-trip tests (read → write → read = original)
- Integration tests using sample files as golden test cases
- Edge case coverage for all known variations

**Validation:**
- All existing tests continue to pass
- New tests validate fix for reported issues
- Sample files (Jean-Paul, Camille) used as regression tests

### Growth Features (Post-MVP)

**Future Enhancements** (if needed after MVP):
- Additional contact field support beyond current set
- Performance optimizations for large contact sets
- Enhanced error reporting and logging
- Backup/restore functionality before sync operations

### Vision (Future)

**Long-term Possibilities:**
- Bi-directional sync (Google Contacts → Obsidian)
- Real-time sync vs. batch processing
- Conflict resolution for concurrent edits
- Support for additional Obsidian metadata formats

## User Journeys

### Journey 1: Contact Sync with CRM Integrity

**User:** Antonin - Independent Consultant using Obsidian as Personal CRM

**Opening Scene - The CRM System:**

Antonin maintains his professional network in Obsidian, where contacts are interconnected through links:
- Contacts link to `[[Companies]]`
- Contacts link to their `[[Managers]]` and `[[Teams]]`
- These contacts appear in opportunity notes, meeting notes, and project documentation
- The entire CRM relies on Obsidian's graph structure to navigate relationships

He needs these contacts in Google Contacts for phone calls, email autocomplete, and mobile access. But there's a problem: every time he syncs, his Obsidian files get corrupted - the `[[brackets]]` disappear, YAML arrays break, and his CRM relationships are destroyed.

**Current Pain:**
- Can't trust the sync tool
- Has to manually fix corrupted files after each sync
- Risks losing critical relationship data
- Hesitates to sync, leading to out-of-date Google Contacts

**Rising Action - The Sync Journey:**

1. **Before Sync:**
   - Opens Obsidian contact file (e.g., Camille Exemple)
   - Verifies data is complete with proper links: `Company:: [[Globex]]`
   - File has proper YAML frontmatter with tags array
   - Has empty `gcontact_id` (new contact) or existing one (update)

2. **Initiating Sync:**
   - Triggers the Google Apps Script sync process
   - System reads all contact files from Drive folder
   - Processes them in batches

3. **The Critical Moment:**
   - System parses the contact data
   - Extracts "Globex" from `[[Globex]]` for Google Contacts
   - **MUST** preserve the original `[[Globex]]` format in the file
   - Updates YAML frontmatter with `gcontact_id` without breaking array structure

**Climax - File Integrity Verification:**

Opens the Obsidian file after sync and sees:
- `Company:: [[Globex]]` - **brackets intact** ✓
- `Manager:: [[Hugo Exemple]]` - **brackets intact** ✓
- YAML frontmatter properly formatted with tags array ✓
- Only change: `gcontact_id: people/c123456` added/updated ✓

Checks Google Contacts:
- All 3 emails present
- Phone number synced
- Company, Role, LinkedIn all transferred correctly

**Resolution - Trust Restored:**

Can now:
- Run sync confidently without fear of data loss
- Keep Google Contacts up-to-date regularly
- Maintain CRM graph integrity in Obsidian
- Navigate relationships: contact → company → other contacts at company
- Link contacts in opportunity and meeting notes without breaking references

**Success State:**
- Sync is transparent (files look unchanged)
- CRM remains functional (all links preserved)
- Google Contacts stay current
- Can sync 100+ contacts without manual cleanup

### Journey 2: Developer Maintenance & Testing

**User:** Developer (Antonin as maintainer)

**Opening Scene - Quality Assurance:**

Before deploying the fixes, needs confidence that the solution works correctly. Has two sample files that represent real-world edge cases:
- Jean-Paul Exemple: Already synced (has `gcontact_id`), simple format
- Camille Exemple: New contact (empty `gcontact_id`), complex with multiple emails, Obsidian links

**The Testing Journey:**

1. **Test Suite Execution:**
   - Runs Jest test suite with sample files
   - Tests validate round-trip integrity: read → parse → write → read = original
   - Edge cases covered: Obsidian links, YAML arrays, multiple emails, angle brackets

2. **Manual Validation:**
   - Deploys to development environment
   - Processes actual contact files
   - Manually inspects files after sync to verify integrity
   - Checks Google Contacts for data accuracy

3. **Deployment Confidence:**
   - All tests pass
   - Manual validation confirms files unchanged
   - Can deploy to production safely

**Success State:**
- Comprehensive test coverage catches regressions
- Can extend functionality without fear of breaking file integrity
- Sample files serve as golden test cases

## API Backend Specific Requirements

The following sections detail the technical requirements specific to this serverless batch processing backend running on Google Apps Script.

### Project-Type Overview

**Architecture Pattern:** Serverless Batch Processing Backend

This is a Google Apps Script backend that processes Obsidian markdown files in batches and syncs them with Google Contacts via the People API. The system operates under platform constraints (limited libraries, 6-minute execution limit) but leverages a comprehensive local testing environment (Node.js/Jest) for validation.

### Technical Architecture Considerations

**Processing Model:**
- **Batch Processing:** Configurable batch size (default: 20 files) to stay within execution limits
- **Resumable State:** Script Properties track progress for continuation across invocations
- **Stateless Execution:** No persistent in-memory state between runs

**Google API Integration:**
- **People API v1:** Contact creation, updates, search
- **Drive API v3:** File reading, metadata updates
- **Sheets API v4:** Configuration management
- **Retry Logic:** Implement retry with exponential backoff for transient API failures

**Platform Constraints:**
- Google Apps Script lacks built-in YAML libraries
- 6-minute execution limit per invocation
- Limited npm package ecosystem
- V8 runtime with ES2020 target

### Data Processing Architecture

**Input Processing:**
- **Source Format:** Obsidian markdown with YAML frontmatter
- **Contact Fields:** Email, Phone, Company, Role, Team, Manager, LinkedIn
- **Obsidian Links:** `[[Company Name]]` format must be preserved

**Parsing Strategy:**

1. **YAML Frontmatter Handling:**
   - **Custom YAML Parser:** Implement lightweight YAML parser/serializer for Apps Script
   - **Surgical Updates:** Only modify `gcontact_id` field, preserve all other frontmatter
   - **Array Preservation:** Maintain structure of tags, aliases arrays
   - **Field Preservation:** Keep date_created, date_updated, title, etc. intact

2. **Obsidian Link Preservation:**
   - **Parse Phase:** Extract clean text from `[[Link]]` → "Link" for Google Contacts
   - **Memory Phase:** Store original format in memory during processing
   - **Write Phase:** Restore `[[Link]]` format when updating file
   - **Apply to:** Company, Team, Manager fields

3. **Email Normalization:**
   - Strip angle brackets: `<email@example.com>` → `email@example.com`
   - Handle comma-separated multiple emails
   - Normalize format consistently

**Output Format:**
- **Target:** Google People API contact resource format
- **Bidirectional Tracking:** Store `gcontact_id` in Obsidian frontmatter

### Testing & Validation Strategy

**Two-Tier Validation Approach:**

**Tier 1: Test-Time Validation (Local)**
- **Environment:** Node.js with Jest, full npm ecosystem
- **Capabilities:** Access to mature YAML libraries (js-yaml, etc.)
- **Focus:** Comprehensive validation before deployment

**Test Coverage:**

1. **YAML Integrity Tests:**
   - Validate YAML remains valid after processing
   - Verify array structures (tags, aliases) preserved
   - Check all frontmatter fields maintained
   - Use mature YAML libraries for validation

2. **Round-Trip Integrity Tests:**
   - Read → Parse → Write → Read = Original file
   - File unchanged except for `gcontact_id` field
   - Byte-level comparison where appropriate

3. **Obsidian Link Tests:**
   - `[[Company]]` format preserved after processing
   - Link extraction works correctly
   - Link restoration works correctly

4. **Edge Case Coverage:**
   - Multiple emails (with/without angle brackets)
   - Empty vs. populated `gcontact_id`
   - Various YAML array formats
   - Complex frontmatter structures

5. **Golden Test Files:**
   - Jean-Paul Exemple (existing contact)
   - Camille Exemple (new contact with complex structure)
   - Use as regression test suite

**Tier 2: Runtime Execution (Apps Script)**
- **Environment:** Google Apps Script with constraints
- **Capabilities:** Limited libraries, custom YAML parser
- **Focus:** Reliable execution with comprehensive logging

**Runtime Error Handling:**
- Use existing logger module for all errors
- Log parsing failures with file context
- Log API failures with retry attempts
- Continue batch processing on individual file failures
- Track and report success/failure metrics

### Error Handling & Recovery

**API Failure Handling:**
- **Retry Logic:** Exponential backoff for transient failures
- **Quota Management:** Respect API rate limits (People API: 90 req/min)
- **Graceful Degradation:** Continue batch on individual API failures

**File Processing Errors:**
- **Parse Failures:** Log error, skip file, continue batch
- **Write Failures:** Log error, preserve original file
- **Validation Failures:** Caught in test suite before deployment

**Logging Strategy:**
- Use existing logger module (`logger.ts`)
- Log levels: INFO (successful operations), ERROR (failures with context)
- Include file context in all log messages
- Stackdriver integration for production monitoring

### Implementation Considerations

**Custom YAML Parser Requirements:**
- **Read:** Parse YAML frontmatter from markdown
- **Validate:** Ensure valid YAML structure
- **Modify:** Update only `gcontact_id` field
- **Write:** Serialize back to valid YAML with preserved formatting
- **Handle:** Arrays (tags, aliases), strings, numbers, dates

**File Write-Back Strategy:**
- Preserve original file structure exactly
- Maintain whitespace and formatting
- Only modify frontmatter `gcontact_id` value
- No changes to markdown body content

**Development Workflow:**
1. Write code with TypeScript in `src/`
2. Write comprehensive unit tests in `test/`
3. Run test suite locally with full YAML validation
4. Build with Rollup (TypeScript → ES2020)
5. Deploy to Apps Script via Clasp
6. Monitor via Stackdriver logs

### Required Sections

**Parsing Logic:**
- Frontmatter extraction from markdown
- YAML parsing (custom implementation)
- Contact field extraction (with Obsidian link handling)
- Email normalization

**Sync Logic:**
- Google Contact search (by `gcontact_id` or email)
- Contact creation vs. update decision
- People API data transformation

**Write-Back Logic:**
- YAML serialization (custom implementation)
- Obsidian link restoration
- File update with preserved structure

**Test Infrastructure:**
- Jest configuration with ts-jest
- Sample file fixtures
- YAML validation libraries (js-yaml for testing)
- Round-trip integrity test framework

## Project Scoping & Phased Development

### MVP Strategy & Philosophy

**MVP Approach:** Complete Bug Fix Release

This is a **reliability-focused MVP** - all three data corruption bugs must be fixed together because they affect the same file write-back process. Shipping with partial fixes would still leave files corrupted and break the CRM graph structure.

**Success Definition:** Users can sync contacts with **zero data corruption** and **complete confidence** in file integrity.

**Resource Requirements:**
- **Developer:** 1 (TypeScript, Google Apps Script, YAML parsing)
- **Testing Environment:** Local Node.js + Jest, Google Apps Script development environment
- **Timeline:** Focused bug fix project (not new feature development)

### MVP Feature Set (Phase 1)

**Core User Journeys Supported:**
- Contact sync with CRM integrity maintained
- Developer testing and validation before deployment

**Must-Have Capabilities - Three Critical Bug Fixes:**

1. **Obsidian Link Preservation**
   - Parse: Extract clean text from `[[Company]]` → "Company"
   - Store: Maintain original format in memory during processing
   - Write: Restore `[[Company]]` format when updating file
   - Apply to: Company, Team, Manager fields

2. **Frontmatter Array Integrity**
   - Custom YAML parser for Google Apps Script environment
   - Surgical updates: Only modify `gcontact_id` field
   - Preserve array structures (tags, aliases)
   - Maintain all existing frontmatter fields
   - Valid YAML output guaranteed

3. **Email Normalization**
   - Strip angle brackets: `<email@example.com>` → `email@example.com`
   - Handle multiple comma-separated emails
   - Consistent format on write-back

**Test Infrastructure (Essential for MVP):**
- Round-trip integrity tests (read → parse → write → read = original)
- YAML validation using mature libraries (js-yaml in test environment)
- Obsidian link preservation tests
- Golden test files (Jean-Paul Exemple, Camille Exemple)
- Edge case coverage (multiple emails, complex frontmatter, empty vs populated `gcontact_id`)

**Non-Goals for MVP:**
- Bi-directional sync (Google → Obsidian)
- New contact fields beyond existing set
- Performance optimizations (current batch processing sufficient)
- Backup/restore functionality
- Preview mode or diff logging

### Post-MVP Features

**Phase 2 (Growth Features - If Needed):**
- Enhanced error reporting with detailed context
- Backup mechanism before file modifications
- Preview/dry-run mode to see changes before applying
- Additional contact field support (addresses, notes, etc.)
- Performance optimizations for very large contact sets (100+ contacts)

**Phase 3 (Vision - Future Possibilities):**
- Bi-directional sync (Google Contacts → Obsidian)
- Real-time sync instead of batch processing
- Conflict resolution for concurrent edits
- Support for additional Obsidian metadata formats
- Multi-user scenarios with shared contact folders

### Risk Mitigation Strategy

**Technical Risks:**

**Risk:** Custom YAML parser might not handle all edge cases
- **Mitigation:** Comprehensive test suite with diverse frontmatter structures
- **Mitigation:** Use js-yaml in test environment to validate outputs
- **Mitigation:** Test with actual contact files beyond samples before deployment

**Risk:** Obsidian link regex might not capture all variations
- **Mitigation:** Test with multiple link formats
- **Mitigation:** Use sample files as regression tests
- **Mitigation:** Log any unmatched patterns for future handling

**Risk:** Breaking existing functionality while fixing bugs
- **Mitigation:** Ensure all existing tests continue to pass
- **Mitigation:** Deploy to development environment first
- **Mitigation:** Manual validation with production-like data

**Market Risks:**

**Risk:** Low market risk - this is a personal tool bug fix
- **Validation:** Works for personal use case first
- **Validation:** Sample files represent real-world scenarios
- **Learning:** Test with 100+ contacts to ensure scalability

**Resource Risks:**

**Risk:** Underestimating YAML parser complexity
- **Contingency:** Start with YAML parser implementation and testing first
- **Contingency:** If custom parser too complex, explore lightweight YAML libraries compatible with Apps Script
- **Contingency:** Focus on exact frontmatter structures currently in use rather than full YAML spec

**Risk:** Testing taking longer than expected
- **Contingency:** Prioritize golden test files first
- **Contingency:** Focus on critical path: round-trip integrity and link preservation
- **Contingency:** Manual testing in dev environment can supplement automated tests initially

## Functional Requirements

The following capabilities define the complete system behavior. Each requirement is testable and implementation-agnostic, serving as the capability contract for all downstream work (UX design, architecture, epic breakdown).

### Contact Data Parsing

- **FR1:** System can extract contact information from Obsidian markdown files with YAML frontmatter
- **FR2:** System can parse YAML frontmatter to extract metadata (title, gcontact_id, tags, aliases, dates)
- **FR3:** System can extract Email field values, including multiple comma-separated emails
- **FR4:** System can extract Phone field values
- **FR5:** System can extract Company field values from both plain text and Obsidian link format `[[Company Name]]`
- **FR6:** System can extract Role field values
- **FR7:** System can extract Team field values from both plain text and Obsidian link format
- **FR8:** System can extract Manager field values from both plain text and Obsidian link format
- **FR9:** System can extract LinkedIn URL field values
- **FR10:** System can normalize email addresses by removing angle brackets (`<email>` → `email`)
- **FR11:** System can extract clean text from Obsidian links (`[[Text]]` → "Text") for API submission

### File Integrity Management

- **FR12:** System can preserve original Obsidian link format (`[[Company]]`) when writing back to files
- **FR13:** System can maintain valid YAML frontmatter structure when updating files
- **FR14:** System can preserve YAML array structures (tags, aliases) without data loss
- **FR15:** System can surgically update only the `gcontact_id` field in frontmatter without modifying other fields
- **FR16:** System can preserve all existing frontmatter fields (date_created, date_updated, title, etc.)
- **FR17:** System can maintain file structure and formatting when writing back (whitespace, indentation)
- **FR18:** System can write files that remain byte-identical to originals except for `gcontact_id` changes

### Google Contacts Synchronization

- **FR19:** System can search for existing Google Contacts by `gcontact_id`
- **FR20:** System can search for existing Google Contacts by email address when `gcontact_id` is not present
- **FR21:** System can create new Google Contacts via People API with extracted contact data
- **FR22:** System can update existing Google Contacts via People API with current contact data
- **FR23:** System can map Obsidian contact fields to Google People API contact resource format
- **FR24:** System can handle multiple email addresses in Google Contacts
- **FR25:** System can handle multiple phone numbers in Google Contacts
- **FR26:** System can store Company and Role in Google Contacts organization structure

### Batch Processing & State Management

- **FR27:** System can process multiple contact files in configurable batch sizes
- **FR28:** System can track processing state across batch invocations
- **FR29:** System can resume processing from last completed batch
- **FR30:** System can filter files to process only those modified since last run
- **FR31:** System can continue batch processing when individual files fail to parse

### Error Handling & Logging

- **FR32:** System can log successful contact sync operations
- **FR33:** System can log file parsing errors with file context
- **FR34:** System can log Google API errors with operation context
- **FR35:** System can retry Google API calls on transient failures with exponential backoff
- **FR36:** System can track and report batch processing metrics (files processed, successes, failures)

### Configuration Management

- **FR37:** System can read configuration from Google Sheets (Drive folder ID, batch size)
- **FR38:** System can store processing state in Script Properties
- **FR39:** System can be triggered manually or via time-driven triggers

### Testing & Validation (Test Environment)

- **FR40:** Test suite can validate round-trip file integrity (read → parse → write → read = original)
- **FR41:** Test suite can validate YAML frontmatter remains valid after processing
- **FR42:** Test suite can validate Obsidian links are preserved after processing
- **FR43:** Test suite can validate contact field extraction accuracy
- **FR44:** Test suite can validate idempotent operations (repeated syncs produce no changes)
- **FR45:** Test suite can use golden test files (sample contacts) as regression tests
- **FR46:** Test suite can validate edge cases (multiple emails, angle brackets, empty gcontact_id, complex frontmatter)

## Non-Functional Requirements

These quality attributes define how well the system must perform. Reliability is the paramount concern - the system must never corrupt data.

### Reliability (Critical)

**Data Integrity (Zero Tolerance):**
- **NFR1:** System must achieve 100% file integrity - files remain byte-identical to originals except for `gcontact_id` field changes
- **NFR2:** System must produce valid YAML frontmatter in 100% of file write operations
- **NFR3:** System must preserve all Obsidian links (`[[Link]]` format) in 100% of file write operations
- **NFR4:** Operations must be idempotent - repeated sync runs on unchanged files produce no file modifications

**Fail-Safe Processing:**
- **NFR5:** When encountering unexpected file formats or parsing errors, system must skip the problematic file and continue batch processing without modifying the file
- **NFR6:** System must never write back to a file if parsing or validation fails
- **NFR7:** System must maintain original file integrity even when sync to Google Contacts fails

**Error Isolation:**
- **NFR8:** Individual file processing failures must not block processing of remaining files in batch
- **NFR9:** System must log all skipped files with detailed error context for investigation
- **NFR10:** Failed syncs must not leave files in partially-updated or corrupted states

### Integration

**API Resilience:**
- **NFR11:** System must handle Google API rate limit errors gracefully with exponential backoff retry strategy
- **NFR12:** System must respect Google People API quota (90 requests/minute) to avoid quota exhaustion
- **NFR13:** System must retry transient API failures (network timeouts, temporary service unavailability) up to 3 times before marking operation as failed
- **NFR14:** System must continue batch processing when individual API calls fail, logging failures for review

**API Compatibility:**
- **NFR15:** System must correctly map all contact fields to Google People API v1 resource format
- **NFR16:** System must handle API response changes gracefully without data loss

### Performance

**Background Processing:**
- **NFR17:** System performance is not time-sensitive - reliability is prioritized over speed
- **NFR18:** System must operate within Google Apps Script 6-minute execution limit through batching
- **NFR19:** System must process batches efficiently enough to avoid unnecessary continuation overhead, but speed is secondary to data integrity

**Resource Management:**
- **NFR20:** System must track batch processing state to enable resumption after execution time limits
- **NFR21:** System must handle processing interruptions gracefully, resuming from last successful state

### Testing & Quality Assurance

**Test Coverage:**
- **NFR22:** Test suite must achieve 100% pass rate before deployment
- **NFR23:** Round-trip integrity tests must validate byte-identical file preservation (except `gcontact_id`)
- **NFR24:** Test suite must validate all edge cases (multiple emails, complex frontmatter, Obsidian links, angle brackets)
- **NFR25:** Golden test files (sample contacts) must pass without any modifications except `gcontact_id` updates

**Validation Requirements:**
- **NFR26:** YAML validation in test environment must use mature libraries (js-yaml) to ensure output validity
- **NFR27:** All Obsidian link preservation must be validated in automated tests before deployment
