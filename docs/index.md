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
# ObsidianToGContact - Project Documentation Index

**Project Type:** Google Apps Script Backend Application  
**Architecture:** Serverless Batch Processing  
**Primary Language:** TypeScript 5.8.3  
**Generated:** 2026-01-30  
**Scan Level:** Quick (Pattern-based analysis)

---

## 🎯 Quick Start

**For AI-Assisted Development:**
This index provides comprehensive project context for brownfield PRD workflows and feature development.

**For Developers:**
Start with [Development Guide](./development-guide.md) for setup instructions.

**For Operations:**
See [Deployment Guide](./deployment-guide.md) for deployment procedures.

---

## 📋 Project Overview

### What is ObsidianToGContact?

A **serverless synchronization application** that bridges Obsidian markdown-based contact management with Google Contacts. Built entirely on Google Apps Script, it processes contact files from Google Drive and automatically creates or updates corresponding Google Contacts entries.

### Key Characteristics

- **Repository Type:** Monolith (single cohesive codebase)
- **Runtime:** Google Apps Script (V8 JavaScript Engine)
- **Language:** TypeScript (compiled to ES2020)
- **Architecture Pattern:** Serverless Batch Processing
- **Entry Point:** `src/index.ts`
- **Deployment:** Clasp (Google Apps Script CLI)

### Technology Stack Summary

| Category | Technology | Version |
|----------|-----------|---------|
| Runtime | Google Apps Script (V8) | Latest |
| Language | TypeScript | 5.8.3 |
| Build Tool | Rollup | 4.40.2 |
| Testing | Jest + ts-jest | 29.7.0 |
| Deployment | Clasp | 3.0.3-alpha |
| Code Quality | ESLint + Prettier + GTS | Latest |

### Core APIs

- **Google People API v1** - Contact management
- **Google Drive API v3** - File operations
- **Google Sheets API v4** - Configuration management
- **Apps Script API** - Trigger management

---

## 📚 Generated Documentation

### Architecture and Design

- **[Project Overview](./project-overview.md)** - Executive summary, purpose, and capabilities
- **[Architecture](./architecture.md)** - Comprehensive system architecture, patterns, and design
- **[Source Tree Analysis](./source-tree-analysis.md)** - Annotated directory structure with critical paths

### Development Resources

- **[Development Guide](./development-guide.md)** - Complete development setup, workflow, and best practices
  - Prerequisites (Node.js >= 22, Google Workspace account)
  - Installation steps
  - Testing strategy (Jest with 4 test files)
  - Code quality tools (ESLint, Prettier, GTS)
  - Common development tasks

### Operations and Deployment

- **[Deployment Guide](./deployment-guide.md)** - Deployment procedures and production operations
  - Google Apps Script setup
  - OAuth and API configuration
  - Development and production environments
  - Deployment process and rollback procedures
  - Monitoring and troubleshooting

---

## 📖 Existing Documentation

### Project Documentation
- **[README.md](../README.md)** - User-facing documentation
  - Features and capabilities
  - Installation instructions
  - Obsidian contact format specification
  - Usage guide and examples
  - Contribution guidelines

### Legal
- **[LICENSE](../LICENSE)** - Apache License 2.0

---

## 🗂️ Project Structure

```
ObsidianToGContact/
├── src/                        # 🎯 Core application source (6 modules)
│   ├── index.ts               # 📍 Main entry point - batch processing
│   ├── obsidian.ts            # 🔄 Obsidian parser and sync logic
│   ├── frontmatter.ts         # 📝 YAML frontmatter parser
│   ├── settings.ts            # ⚙️ Settings management
│   ├── logger.ts              # 📊 Logging utilities
│   └── errors.ts              # ⚠️ Custom error classes
│
├── test/                       # 🧪 Comprehensive test suite (4 files, 1175+ lines)
│   ├── index.test.ts
│   ├── obsidian.test.ts       # 624 lines
│   ├── frontmatter.test.ts    # 551 lines
│   ├── errors.test.ts
│   └── samples/               # Test contact files
│
├── dist/                       # 📦 Build output (deployed to Google Apps Script)
├── docs/                       # 📚 This documentation directory
└── [configs]                   # Build, test, deployment configuration
```

### Critical Directories

| Directory | Purpose | Key Files |
|-----------|---------|-----------|
| `src/` | Core application | 6 TypeScript modules |
| `test/` | Test suite | 4 test files + sample data |
| `dist/` | Build output | Bundled code for deployment |
| `docs/` | Documentation | AI-assisted dev docs |

---

## 🔧 Quick Reference

### Key Commands

```bash
# Development
npm install              # Install dependencies
npm test                 # Run test suite
npm run lint             # Lint and format code
npm run build            # Build project

# Deployment
npm run deploy           # Deploy to development
npm run deploy:prod      # Deploy to production
```

### Entry Points

| File | Purpose | Exports |
|------|---------|---------|
| `src/index.ts` | Main orchestration | `processContacts()`, `processSingleContact()` |
| `src/obsidian.ts` | Contact parsing | Markdown parser, sync logic |
| `src/frontmatter.ts` | Metadata extraction | YAML parser |
| `src/settings.ts` | Configuration | Settings from Google Sheets |

### Configuration

**Location:** Google Sheets (Settings sheet)

| Setting | Purpose | Default |
|---------|---------|---------|
| `FOLDER` | Drive folder ID with contact files | Required |
| `BATCH_SIZE` | Files to process per batch | 20 |
| `RESET` | Reset processing state | No |

### OAuth Scopes

```
https://www.googleapis.com/auth/drive
https://www.googleapis.com/auth/contacts
https://www.googleapis.com/auth/script.scriptapp
https://www.googleapis.com/auth/spreadsheets.currentonly
```

---

## 🏗️ Architecture Highlights

### Processing Flow

```
Time Trigger → Load Settings → List Drive Files → Process Batch
     ↓               ↓              ↓                    ↓
  Scheduled    Google Sheets   Filter Modified    Parse + Sync
  Execution    Configuration   Since Last Run     Contact Data
                                                        ↓
                                                  Google People API
                                                   (Create/Update)
```

### Module Architecture

```
┌──────────────────────────────────────────────────┐
│                 index.ts                          │
│         Batch Processing Orchestration           │
└─────────────┬────────────────────────────────────┘
              │
    ┌─────────┴─────────┬──────────────┬──────────┐
    │                   │              │          │
    ▼                   ▼              ▼          ▼
┌──────────┐    ┌──────────────┐  ┌────────┐  ┌────────┐
│obsidian.ts│    │frontmatter.ts│  │settings│  │logger  │
│  Parser   │    │    Parser    │  │  .ts   │  │  .ts   │
└──────────┘    └──────────────┘  └────────┘  └────────┘
```

### Key Design Patterns

- **Serverless Batch Processing** - Event-driven with batching
- **Repository Pattern** - Abstraction over Google APIs
- **Facade Pattern** - Simplified parsing interfaces
- **Strategy Pattern** - Configurable batch sizes
- **State Pattern** - Resumable processing

---

## 🧪 Testing Strategy

### Test Coverage

| Module | Test File | Lines | Coverage |
|--------|-----------|-------|----------|
| Main Logic | `index.test.ts` | - | Core orchestration |
| Obsidian Parser | `obsidian.test.ts` | 624 | Parsing, sync logic |
| Frontmatter | `frontmatter.test.ts` | 551 | YAML extraction |
| Errors | `errors.test.ts` | - | Error handling |

**Total Test Code:** 1,175+ lines

### Test Data

- `test/samples/Jean-Paul Exemple.md` - International characters
- `test/samples/Camille Exemple.md` - Multiple fields

### Running Tests

```bash
npm test                  # Run all tests
npm test -- --watch       # Watch mode
npm test -- --coverage    # With coverage report
```

---

## 🚀 Deployment Architecture

### Build Pipeline

```
TypeScript (src/) → Rollup Bundle → Cleanup → License Headers
                                                      ↓
                                              dist/index.js
                                                      ↓
                                              clasp push
                                                      ↓
                                          Google Apps Script
```

### Environments

1. **Development**
   - Script ID in `.clasp.json`
   - Development Google Sheet
   - Test Drive folder
   - Command: `npm run deploy`

2. **Production**
   - Script ID in `.clasp-prod.json`
   - Production Google Sheet
   - Production Drive folder
   - Command: `npm run deploy:prod`

### Runtime Configuration

- **Platform:** Google Apps Script
- **Engine:** V8 JavaScript
- **Execution Limit:** 6 minutes per invocation
- **Timezone:** Europe/Paris
- **Logging:** Stackdriver/Cloud Logging

---

## 🛡️ Security and Permissions

### Authentication

- **OAuth 2.0** for all API access
- **User context** execution
- **No service accounts** (direct user authorization)

### Data Access

- **Google Drive**: Read contact files, update metadata
- **Google Contacts**: Full read/write access
- **Google Sheets**: Settings sheet only (currentonly scope)
- **No external access**: All data stays in Google ecosystem

### Best Practices

- Minimal OAuth scopes
- Audit logging via Stackdriver
- Input validation for parsed data
- No hardcoded credentials

---

## ⚡ Performance Considerations

### Optimization Strategies

1. **Batch Processing** - Configurable batch size (default: 20)
2. **Incremental Updates** - Only process modified files
3. **Efficient APIs** - Minimal API calls per file
4. **Error Recovery** - Continue on individual failures

### Constraints

- **Execution Time**: 6 minutes maximum
- **API Quotas**: People API (90 req/min), Drive API (1000 req/100s)
- **Daily Quota**: 90 minutes total execution time

### Typical Performance

- **20 files** processed in **30-60 seconds**
- **Scalable** to hundreds of contacts via batching
- **Resumable** with state-based continuation

---

## 📊 Monitoring and Logging

### Log Locations

1. **Apps Script Execution Dashboard**
   - Execution history
   - Duration and status
   - Trigger monitoring

2. **Google Cloud Logging**
   - Detailed structured logs
   - Error analysis
   - Performance metrics

### Log Levels

- **INFO**: Successful operations
- **ERROR**: Error conditions with context
- **DEBUG**: Detailed debugging info

---

## 🎓 Getting Started

### For New Developers

1. Read [Project Overview](./project-overview.md) for context
2. Follow [Development Guide](./development-guide.md) for setup
3. Review [Architecture](./architecture.md) for design understanding
4. Check [Source Tree Analysis](./source-tree-analysis.md) for code navigation
5. Run `npm test` to verify setup

### For Brownfield PRD Workflows

1. Start with this index for project context
2. Reference [Architecture](./architecture.md) for system design
3. Check [Source Tree Analysis](./source-tree-analysis.md) for integration points
4. Review [Development Guide](./development-guide.md) for development patterns
5. Use existing test files as examples for new features

### For Operations

1. Review [Deployment Guide](./deployment-guide.md)
2. Set up Google Cloud Console access
3. Configure OAuth and enable APIs
4. Deploy to development first
5. Test and verify before production

---

## 🔗 Related Resources

### Google Documentation

- [Google Apps Script Documentation](https://developers.google.com/apps-script)
- [Google People API Reference](https://developers.google.com/people)
- [Google Drive API](https://developers.google.com/drive)
- [Clasp Documentation](https://github.com/google/clasp)

### Development Tools

- [TypeScript Handbook](https://www.typescriptlang.org/docs/)
- [Jest Testing Framework](https://jestjs.io/)
- [Rollup Documentation](https://rollupjs.org/)
- [ESLint Rules](https://eslint.org/docs/rules/)

### External Tools

- [Obsidian](https://obsidian.md/) - Knowledge base application
- [Google TypeScript Style Guide](https://google.github.io/styleguide/tsguide.html)

---

## 🐛 Troubleshooting

### Common Issues

| Issue | Solution | Reference |
|-------|----------|-----------|
| Build fails | Check Node.js version >= 22 | [Development Guide](./development-guide.md) |
| Tests failing | Run `npm install` to update deps | [Development Guide](./development-guide.md) |
| Deploy fails | Verify `.clasp.json` and re-auth | [Deployment Guide](./deployment-guide.md) |
| OAuth errors | Check scopes in Cloud Console | [Deployment Guide](./deployment-guide.md) |
| Execution timeout | Reduce `BATCH_SIZE` in settings | [Architecture](./architecture.md) |

---

## 📝 Notes for AI-Assisted Development

### This Documentation Supports

- **Brownfield PRD workflows** - Full context for planning new features
- **Feature development** - Clear integration points and patterns
- **Refactoring** - Understanding of existing architecture
- **Testing** - Examples and test strategy
- **Deployment** - Complete deployment procedures

### Key Integration Points

1. **Google APIs** - People, Drive, Sheets (see [Architecture](./architecture.md))
2. **Obsidian Format** - Markdown with YAML frontmatter (see [README](../README.md))
3. **Settings** - Google Sheets-based configuration (see [Development Guide](./development-guide.md))
4. **State Management** - Script Properties for resumable processing (see [Architecture](./architecture.md))

### Reusable Components

- **Parser modules** (`obsidian.ts`, `frontmatter.ts`) - Extend for new fields
- **Logger** (`logger.ts`) - Use for consistent logging
- **Error classes** (`errors.ts`) - Add new error types
- **Test infrastructure** - Pattern for new test files

---

## 📅 Maintenance

**Documentation Generated:** 2026-01-30  
**Scan Type:** Quick (Pattern-based)  
**Workflow Version:** 1.2.0  
**Project Version:** 0.0.0

### Keeping Documentation Updated

- Re-run documentation workflow after major changes
- Update README.md for user-facing changes
- Update architecture.md for design changes
- Add tests for new functionality

---

## 📄 License

Apache License 2.0 - See [LICENSE](../LICENSE) for details

Copyright 2023 Google LLC

---

**🎯 For AI-Assisted Development:** This index provides comprehensive context for brownfield PRD workflows. Reference specific documents for detailed information on architecture, development, or deployment.

**👨‍💻 For Developers:** Start with [Development Guide](./development-guide.md) to set up your environment and begin contributing.

**🚀 For Operations:** See [Deployment Guide](./deployment-guide.md) for deployment procedures and production management.
