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
# Architecture Documentation

**Project:** ObsidianToGContact  
**Type:** Google Apps Script Backend Application  
**Version:** 0.0.0  
**Last Updated:** 2026-01-30

---

## Executive Summary

**ObsidianToGContact** is a serverless synchronization application that bridges Obsidian markdown-based contact management with Google Contacts. Built on Google Apps Script, it processes contact files stored in Google Drive and automatically creates or updates corresponding entries in Google Contacts.

### Key Characteristics

- **Serverless Architecture**: Runs entirely on Google Apps Script infrastructure
- **Event-Driven**: Triggered execution with time-based scheduling
- **Batch Processing**: Handles large datasets through intelligent batching
- **Stateless Execution**: State managed via Script Properties and Google Sheets
- **API-First Integration**: Direct integration with Google People API and Drive API

### Primary Use Case

Enable users to maintain contact information in Obsidian's markdown format while automatically synchronizing with Google Contacts for broader ecosystem integration (Gmail, Calendar, Phone, etc.).

---

## Technology Stack

| Category | Technology | Version | Purpose |
|----------|-----------|---------|---------|
| **Runtime** | Google Apps Script | V8 | Serverless execution environment |
| **Language** | TypeScript | 5.8.3 | Type-safe development |
| **Target** | ES2020 | - | JavaScript compilation target |
| **Build Tool** | Rollup | 4.40.2 | Module bundling |
| **Testing** | Jest | 29.7.0 | Unit testing framework |
| **Test Runtime** | ts-jest | 29.3.2 | TypeScript support for Jest |
| **Linting** | ESLint | 8.57.1 | Code quality enforcement |
| **Formatting** | Prettier | 3.5.3 | Code formatting |
| **Style Guide** | GTS | 6.0.2 | Google TypeScript Style |
| **Deployment** | Clasp | 3.0.3-alpha | Apps Script CLI tool |
| **Package Manager** | npm | - | Dependency management |

### Google APIs

| API | Version | Purpose |
|-----|---------|---------|
| **People API** | v1 | Contact creation, updates, search |
| **Drive API** | v3 (implicit) | File listing, reading, metadata updates |
| **Sheets API** | v4 (implicit) | Configuration management |
| **Apps Script API** | - | Script execution and triggers |

### OAuth Scopes

```json
[
  "https://www.googleapis.com/auth/drive",
  "https://www.googleapis.com/auth/contacts",
  "https://www.googleapis.com/auth/script.scriptapp",
  "https://www.googleapis.com/auth/spreadsheets.currentonly"
]
```

---

## Architecture Pattern

### Primary Pattern: **Serverless Batch Processing**

The application follows a serverless, event-driven architecture with batch processing capabilities:

```
┌─────────────────────────────────────────────────────────────────┐
│                        Trigger Layer                             │
│  ┌──────────────┐  ┌──────────────┐  ┌────────────────────┐   │
│  │ Time-Driven  │  │    Manual    │  │  Custom Menu       │   │
│  │   Trigger    │  │  Invocation  │  │  (Google Sheet)    │   │
│  └──────┬───────┘  └──────┬───────┘  └────────┬───────────┘   │
└─────────┼──────────────────┼───────────────────┼───────────────┘
          │                  │                   │
          └──────────────────┴───────────────────┘
                             │
                             ▼
┌─────────────────────────────────────────────────────────────────┐
│                    Orchestration Layer                           │
│  ┌────────────────────────────────────────────────────────┐    │
│  │              Main Batch Processor                       │    │
│  │  • Load settings from Google Sheets                    │    │
│  │  • Get processing state from Script Properties         │    │
│  │  • List files from Drive (filtered by lastModified)    │    │
│  │  • Process files in batches (BATCH_SIZE)               │    │
│  │  • Save state after each batch                          │    │
│  │  • Schedule continuation if needed                      │    │
│  └─────────────────────┬──────────────────────────────────┘    │
└────────────────────────┼─────────────────────────────────────────┘
                         │
                         ▼
┌─────────────────────────────────────────────────────────────────┐
│                    Processing Layer                              │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────────┐     │
│  │   Obsidian   │  │  Frontmatter │  │     Contact      │     │
│  │    Parser    │  │    Parser    │  │   Sync Logic     │     │
│  └──────┬───────┘  └──────┬───────┘  └────────┬─────────┘     │
└─────────┼──────────────────┼───────────────────┼───────────────┘
          │                  │                   │
          └──────────────────┴───────────────────┘
                             │
                             ▼
┌─────────────────────────────────────────────────────────────────┐
│                    Integration Layer                             │
│  ┌────────────────┐  ┌────────────────┐  ┌─────────────────┐  │
│  │  Google Drive  │  │ Google People  │  │  Google Sheets  │  │
│  │      API       │  │      API       │  │      API        │  │
│  │ • Read files   │  │ • Search       │  │ • Read settings │  │
│  │ • List files   │  │ • Create       │  │ • Write logs    │  │
│  │ • Update meta  │  │ • Update       │  │                 │  │
│  └────────────────┘  └────────────────┘  └─────────────────┘  │
└─────────────────────────────────────────────────────────────────┘
```

### Secondary Patterns

1. **Repository Pattern**: Abstract Google API interactions
2. **Facade Pattern**: Simplified interface for complex parsing logic
3. **Strategy Pattern**: Configurable batch processing strategies
4. **State Pattern**: Processing state management for resumability

---

## System Architecture

### Component Overview

#### 1. Entry Point (`index.ts`)
**Responsibilities:**
- Expose Google Apps Script functions
- Orchestrate batch processing workflow
- Manage execution triggers
- Handle top-level error recovery

**Key Functions:**
- Main processing loop
- Batch state management
- Trigger scheduling
- Settings coordination

#### 2. Obsidian Parser (`obsidian.ts`)
**Responsibilities:**
- Parse Obsidian markdown format
- Extract contact fields (Email, Phone, Company, etc.)
- Handle Obsidian-specific syntax (internal links, etc.)
- Coordinate with frontmatter parser

**Supported Fields:**
- Email (multiple, comma-separated)
- Phone (multiple, comma-separated)
- Company (with Obsidian link support)
- Role/Job Title
- Team (with Obsidian link support)
- LinkedIn URL
- Manager (with Obsidian link support)

#### 3. Frontmatter Parser (`frontmatter.ts`)
**Responsibilities:**
- Parse YAML frontmatter from markdown
- Extract metadata (title, gcontact_id, tags, dates)
- Handle parsing errors gracefully

**Extracted Metadata:**
- `gcontact_id`: Google Contact ID (for updates)
- `title`: Contact name
- `date_created`: Creation timestamp
- `tags`: Contact categorization

#### 4. Settings Manager (`settings.ts`)
**Responsibilities:**
- Read configuration from Google Sheets
- Validate settings
- Provide defaults
- Manage Script Properties

**Settings:**
- `FOLDER`: Drive folder ID containing contacts
- `BATCH_SIZE`: Files per batch (default: 20)
- `RESET`: Reset flag for clearing state

#### 5. Logger (`logger.ts`)
**Responsibilities:**
- Centralized logging
- Structured log messages
- Integration with Stackdriver/Cloud Logging
- Error context preservation

#### 6. Error Handling (`errors.ts`)
**Responsibilities:**
- Custom error classes
- Error categorization
- Context-rich error messages

**Error Types:**
- File operation errors
- Contact creation errors
- Contact retrieval errors
- Contact search errors

---

## Data Architecture

### Data Models

#### Obsidian Contact File Structure

```markdown
---
gcontact_id: 12345
title: John Doe
date_created: 2022-11-10 10:24
tags:
  - contacts
  - important
---

# John Doe

Email:: john.doe@example.com, work.john@example.com
Phone:: +1-555-123-4567, +1-555-987-6543
Company:: [[Acme Corporation]]
Role:: Senior Developer
Team:: [[Engineering Team]]
Linkedin:: https://www.linkedin.com/in/johndoe
Manager:: [[Jane Smith]]
```

#### Google Contact Resource (People API)

```json
{
  "resourceName": "people/c12345",
  "names": [{"displayName": "John Doe"}],
  "emailAddresses": [
    {"value": "john.doe@example.com"},
    {"value": "work.john@example.com"}
  ],
  "phoneNumbers": [
    {"value": "+1-555-123-4567"},
    {"value": "+1-555-987-6543"}
  ],
  "organizations": [
    {"name": "Acme Corporation", "title": "Senior Developer"}
  ]
}
```

#### Settings Model (Google Sheets)

| Key | Value | Type |
|-----|-------|------|
| FOLDER | 1Abc...123 | String (Drive Folder ID) |
| BATCH_SIZE | 20 | Number |
| RESET | No | String (Yes/No) |

#### Processing State (Script Properties)

```json
{
  "lastProcessedTime": "2026-01-30T00:00:00.000Z",
  "currentBatch": 3,
  "filesProcessed": 60,
  "filesTotal": 150,
  "continuation": true
}
```

### Data Flow

```
1. Trigger Fires
        ↓
2. Load Settings (Google Sheets)
        ↓
3. Load State (Script Properties)
        ↓
4. List Files (Google Drive API)
   • Filter by folder
   • Filter by lastModifiedTime > lastProcessedTime
   • Sort by name
        ↓
5. Process Batch
   For each file (up to BATCH_SIZE):
     a. Read file content (Drive API)
     b. Parse frontmatter (YAML)
     c. Parse contact fields (Markdown)
     d. Search for existing contact (People API)
        • By gcontact_id if present
        • By email address otherwise
     e. Create or Update contact (People API)
     f. Update file metadata with gcontact_id (Drive API)
        ↓
6. Save State (Script Properties)
   • Update lastProcessedTime
   • Save batch cursor
        ↓
7. Check Continuation
   IF more files:
     Schedule next execution
   ELSE:
     Mark complete
```

---

## API Design

### Exposed Google Apps Script Functions

Since this is a Google Apps Script project, functions are exposed at the top level:

```typescript
// Main processing function (called by triggers)
function processContacts(): void

// Manual single contact processing
function processSingleContact(fileId: string): void

// Settings initialization
function initializeSettings(): void

// Reset processing state
function resetState(): void

// Custom menu builder
function onOpen(): void
```

### Internal Module APIs

#### Obsidian Module
```typescript
function parseContact(fileContent: string): Contact
function extractContactFields(markdown: string): ContactFields
function updateContactInDrive(fileId: string, gcontactId: string): void
```

#### Frontmatter Module
```typescript
function parseFrontmatter(markdown: string): FrontmatterData
function extractGContactId(frontmatter: FrontmatterData): string | null
```

#### Settings Module
```typescript
function loadSettings(): Settings
function getScriptProperty(key: string): string | null
function setScriptProperty(key: string, value: string): void
```

---

## Source Tree (Annotated)

```
src/
├── index.ts               # 📍 Main entry point
│                          # • Batch processing orchestration
│                          # • Trigger management
│                          # • Top-level error handling
│
├── obsidian.ts            # 🔄 Obsidian integration
│                          # • Markdown parsing
│                          # • Contact field extraction
│                          # • Google Contact sync logic
│                          # • Drive file updates
│
├── frontmatter.ts         # 📝 YAML frontmatter parser
│                          # • YAML parsing
│                          # • Metadata extraction
│                          # • gcontact_id retrieval
│
├── settings.ts            # ⚙️ Configuration management
│                          # • Google Sheets integration
│                          # • Script Properties access
│                          # • Settings validation
│
├── logger.ts              # 📊 Logging utilities
│                          # • Structured logging
│                          # • Stackdriver integration
│                          # • Error context
│
└── errors.ts              # ⚠️ Error definitions
                           # • Custom error classes
                           # • Error categorization
                           # • Context preservation
```

---

## Testing Strategy

### Test Coverage

| Module | Test File | Lines | Focus |
|--------|-----------|-------|-------|
| Obsidian Parser | `obsidian.test.ts` | 624 | Parsing, field extraction, sync logic |
| Frontmatter Parser | `frontmatter.test.ts` | 551 | YAML parsing, metadata extraction |
| Main Logic | `index.test.ts` | - | Batch processing, orchestration |
| Error Handling | `errors.test.ts` | - | Custom errors, error scenarios |

### Testing Approach

**Unit Tests (Jest):**
- All modules have corresponding test files
- Mocked Google Apps Script APIs
- Test sample data in `test/samples/`
- Coverage for error conditions and edge cases

**Integration Testing:**
- Manual testing in Google Apps Script environment
- Development Google Sheet for testing
- Test contact files in development Drive folder

**Test Data:**
- `Jean-Paul Exemple.md` - Sample contact with international characters
- `Camille Exemple.md` - Sample contact with various fields

### Test Execution

```bash
# Run all tests
npm test

# Watch mode (development)
npm test -- --watch

# With coverage
npm test -- --coverage
```

---

## Deployment Architecture

### Build Process

```
TypeScript Source (src/)
        ↓
[TypeScript Compiler]
        ↓
ES2020 JavaScript
        ↓
[Rollup Bundler]
        ↓
Single Bundle (dist/index.js)
        ↓
[License Headers + Cleanup]
        ↓
Production Bundle
        ↓
[Clasp Push]
        ↓
Google Apps Script Project
```

### Runtime Environment

- **Platform**: Google Apps Script
- **Runtime**: V8 JavaScript Engine
- **Execution Model**: Serverless, event-driven
- **Execution Limit**: 6 minutes per invocation
- **State Persistence**: Script Properties, Google Sheets
- **Logging**: Stackdriver/Cloud Logging
- **Timezone**: Europe/Paris (configurable)

### Deployment Targets

1. **Development Environment**
   - Script ID in `.clasp.json`
   - Development Google Sheet
   - Test Drive folder

2. **Production Environment**
   - Script ID in `.clasp-prod.json`
   - Production Google Sheet
   - Production Drive folder

---

## Security Architecture

### Authentication & Authorization

- **OAuth 2.0**: All API access via OAuth
- **Scopes**: Minimal required permissions
- **User Context**: Runs as authenticated user
- **No Service Accounts**: Direct user authorization

### Data Access

- **Google Drive**: Read-only contact files, write metadata
- **Google Contacts**: Full read/write access
- **Google Sheets**: Settings sheet only (currentonly scope)
- **No External Access**: All data stays within Google ecosystem

### Security Best Practices

- No hardcoded credentials
- Minimal OAuth scopes
- Audit logging via Stackdriver
- Input validation for all parsed data
- Error messages don't expose sensitive data

---

## Performance Considerations

### Optimization Strategies

1. **Batch Processing**
   - Configurable batch size (default: 20)
   - Prevents timeout (6-minute limit)
   - Resumable processing with state management

2. **Incremental Updates**
   - Only process files modified since last run
   - Uses `lastModifiedTime` filtering
   - Reduces API calls and execution time

3. **API Efficiency**
   - Minimal API calls per file
   - Bulk operations where possible
   - Caching of settings and state

4. **Error Recovery**
   - Continue on individual file errors
   - State saved after each batch
   - Automatic retry via rescheduling

### Performance Metrics

- **Typical Execution**: 20 files in 30-60 seconds
- **API Quota**: Well within People API limits (90 req/min)
- **Scalability**: Handles 100s of contacts via batching
- **Resumability**: State-based continuation for large datasets

---

## Monitoring and Observability

### Logging

- **Logger Module**: Centralized logging (`logger.ts`)
- **Log Levels**: INFO, ERROR, DEBUG
- **Stackdriver Integration**: All logs to Cloud Logging
- **Structured Logging**: Context-rich log messages

### Execution Monitoring

**Apps Script Execution Dashboard:**
- Execution history
- Duration tracking
- Error rates
- Trigger status

**Google Cloud Console:**
- Detailed logs with filtering
- Error analysis
- Performance metrics
- Audit trail

### Alerting

- Manual monitoring via execution dashboard
- Cloud Logging-based alerts (optional)
- Email notifications on trigger failures

---

## Limitations and Constraints

### Google Apps Script Limits

- **Execution Time**: 6 minutes maximum per execution
- **Daily Quota**: 90 minutes total execution time per day
- **Triggers**: Limited concurrent executions

### API Quotas

- **People API**: 90 requests/minute/user
- **Drive API**: 1000 requests/100 seconds/user
- **Sheets API**: 500 requests/100 seconds/user

### Design Constraints

- **Stateless Execution**: No in-memory state between runs
- **No Real-time Sync**: Trigger-based, not event-driven
- **Single User Context**: Runs as script owner
- **No Direct Database**: Uses Script Properties for state

### Known Limitations

- Large files (>5MB) may cause memory issues
- Obsidian link resolution is text-based (no actual linking)
- No conflict resolution for concurrent Google Contact edits
- Timezone handling may require manual configuration

---

## Future Architecture Considerations

### Potential Enhancements

1. **Event-Driven Architecture**
   - Drive change notifications
   - Real-time sync instead of polling

2. **Advanced State Management**
   - Cloud Firestore for persistent state
   - Better handling of large datasets

3. **Parallel Processing**
   - Multiple concurrent executions
   - Improved throughput

4. **Enhanced Error Recovery**
   - Retry with exponential backoff
   - Dead letter queue for failed files

5. **Observability**
   - Custom metrics
   - Performance dashboards
   - Automated alerting

---

## Related Documentation

- [Source Tree Analysis](./source-tree-analysis.md) - Detailed file structure
- [Development Guide](./development-guide.md) - Development setup and workflow
- [Deployment Guide](./deployment-guide.md) - Deployment procedures
- [README.md](../README.md) - User documentation and feature overview

---

## Glossary

- **Apps Script**: Google's serverless JavaScript platform
- **Clasp**: Command-line Apps Script Projects tool
- **OAuth**: Open Authorization standard for API access
- **People API**: Google's contact management API
- **Script Properties**: Key-value storage for Apps Script
- **Trigger**: Scheduled or event-based execution mechanism
- **Frontmatter**: YAML metadata section in Obsidian markdown
- **GTS**: Google TypeScript Style guide
