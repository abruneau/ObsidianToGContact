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
# Project Overview

**Project Name:** ObsidianToGContact  
**Version:** 0.0.0  
**Type:** Google Apps Script Backend Application  
**Generated:** 2026-01-30

---

## Executive Summary

**ObsidianToGContact** is a serverless synchronization tool that bridges the gap between Obsidian's markdown-based contact management and Google Contacts. It enables users to maintain their contact information in human-readable markdown format while automatically keeping Google Contacts synchronized for broader ecosystem integration.

The application runs entirely on Google Apps Script infrastructure, leveraging Google's serverless platform to process contact files from Google Drive and sync them with Google Contacts using the People API.

---

## Project Purpose

### Problem Statement
Users who manage contacts in Obsidian markdown files want to synchronize this information with Google Contacts for access across:
- Gmail
- Google Calendar
- Android/iOS phones
- Other Google Workspace applications

Manually maintaining contacts in two places is error-prone and time-consuming.

### Solution
An automated, serverless synchronization system that:
1. Monitors a Google Drive folder for Obsidian contact files
2. Parses markdown-formatted contact information
3. Creates or updates corresponding Google Contacts
4. Maintains bidirectional linkage via contact IDs
5. Processes changes incrementally in batches

---

## Repository Structure

**Type:** Monolith (Single cohesive codebase)

```
ObsidianToGContact/
├── src/                   # Core application source (6 TypeScript modules)
├── test/                  # Comprehensive test suite (4 test files)
├── dist/                  # Build output (deployed to Google Apps Script)
├── docs/                  # Project documentation (this directory)
├── _bmad/                 # BMAD framework resources
└── [config files]         # Build, test, and deployment configuration
```

**Key Directories:**
- **src/**: All application logic in TypeScript
- **test/**: Unit tests with sample contact files
- **dist/**: Rollup-bundled code for deployment
- **docs/**: AI-assisted development documentation

---

## Technology Stack Summary

### Primary Technologies

| Layer | Technology | Version |
|-------|-----------|---------|
| **Runtime** | Google Apps Script (V8) | Latest |
| **Language** | TypeScript | 5.8.3 |
| **Build** | Rollup | 4.40.2 |
| **Testing** | Jest + ts-jest | 29.7.0 |
| **Deployment** | Clasp | 3.0.3-alpha |
| **Code Quality** | ESLint + Prettier + GTS | Latest |

### Google APIs

- **People API v1** - Contact management (create, update, search)
- **Drive API v3** - File access and metadata updates
- **Sheets API v4** - Configuration management
- **Apps Script API** - Trigger management

### Development Tools

- Node.js >= 22.0.0
- npm (package management)
- Git (version control)
- TypeScript compiler
- Rollup bundler with plugins

---

## Architecture Classification

### Pattern: **Serverless Batch Processing**

```
Trigger → Orchestration → Processing → Google APIs
   ↓            ↓              ↓            ↓
Time-Based   Settings     Parse Files   Drive/People/Sheets
 Events      Management    Transform      API Calls
                          Sync Logic
```

**Key Characteristics:**
- **Event-Driven**: Trigger-based execution
- **Stateless**: No persistent server, state in Script Properties
- **Batch Processing**: Handles large datasets incrementally
- **API-First**: Direct integration with Google services
- **OAuth-Secured**: User-context authorization

**Architecture Style:** Service-oriented with functional decomposition

---

## Core Features

### 1. Contact Synchronization
- **Bidirectional awareness**: Tracks Google Contact IDs in Obsidian files
- **Incremental processing**: Only syncs modified files
- **Intelligent merging**: Updates existing contacts without duplication
- **Multi-field support**: Email, Phone, Company, Role, LinkedIn, Manager

### 2. Batch Processing
- **Configurable batch size**: Prevents timeouts (default: 20 files)
- **State management**: Resumable processing for large datasets
- **Automatic continuation**: Self-scheduling for remaining batches
- **Error resilience**: Continues despite individual file failures

### 3. Flexible Configuration
- **Google Sheets UI**: User-friendly settings management
- **Runtime configuration**: No code changes for adjustments
- **Drive folder targeting**: Point to any folder with contacts
- **Batch size tuning**: Optimize for file size and volume

### 4. Comprehensive Error Handling
- **Custom error classes**: Categorized error types
- **Detailed logging**: Context-rich error messages
- **Stackdriver integration**: Cloud-based log analysis
- **Graceful degradation**: Partial success on batch errors

---

## Quick Reference

### Entry Point
- **File**: `src/index.ts`
- **Main Function**: `processContacts()`
- **Trigger Type**: Time-driven (scheduled execution)

### Key Modules
- **index.ts** - Orchestration and batch processing
- **obsidian.ts** - Markdown parsing and sync logic
- **frontmatter.ts** - YAML metadata extraction
- **settings.ts** - Configuration management
- **logger.ts** - Centralized logging
- **errors.ts** - Error definitions

### Configuration
- **Location**: Google Sheets (Settings sheet)
- **Key Settings**: FOLDER (Drive folder ID), BATCH_SIZE, RESET

### Deployment
- **Tool**: Clasp (Google Apps Script CLI)
- **Build**: Rollup bundler with TypeScript compilation
- **Commands**: `npm run deploy` (dev), `npm run deploy:prod` (prod)

### Testing
- **Framework**: Jest with ts-jest
- **Coverage**: 4 test files, 1175+ lines of test code
- **Command**: `npm test`

---

## Project Statistics

### Codebase Metrics
- **Source Files**: 6 TypeScript modules
- **Test Files**: 4 comprehensive test suites
- **Test Samples**: 2 example contact files
- **Configuration Files**: 10+ build/test/deploy configs

### Dependencies
- **Total Packages**: 22 npm packages
- **Direct Dependencies**: 22 (all dev dependencies)
- **Key Dependencies**: TypeScript, Rollup, Jest, Clasp, ESLint, Prettier

### Build Output
- **Bundle Format**: ESM (ES Modules)
- **Target**: ES2020 JavaScript
- **Output**: Single bundled file with license headers

---

## Development Workflow

### Local Development
```bash
npm install          # Install dependencies
npm test            # Run tests
npm run lint        # Check code quality
npm run build       # Build for deployment
```

### Deployment
```bash
npm run deploy      # Deploy to development
npm run deploy:prod # Deploy to production
```

### Quality Checks
- TypeScript type checking (strict mode)
- ESLint linting with auto-fix
- Prettier code formatting
- License header validation
- Comprehensive unit tests

---

## Use Cases

### Primary Use Case: Individual Contact Management
A user maintains contact information in Obsidian markdown:
1. Creates/updates contact files in Google Drive
2. Script automatically processes changes
3. Google Contacts stay synchronized
4. Contact ID added to markdown for tracking

### Secondary Use Case: Team Contact Directory
Team members share contact database:
1. Centralized Drive folder with contact files
2. Each team member's script syncs to their Google Contacts
3. Updates propagate through markdown file changes

### Administrative Use Case: Bulk Contact Import
Migrate contacts from markdown to Google:
1. Prepare contact files in Obsidian format
2. Place in Drive folder
3. Script processes all files in batches
4. Google Contacts populated automatically

---

## Integration Points

### Google Workspace Integration
- **Gmail**: Synced contacts appear in compose autocomplete
- **Calendar**: Contacts available for event invitations
- **Drive**: Source of truth for contact files
- **Sheets**: Configuration and settings UI
- **Mobile**: Synced to Android/iOS via Google Contacts

### Obsidian Integration
- **File Format**: Standard Obsidian markdown with frontmatter
- **Internal Links**: Preserves Obsidian link syntax for relationships
- **Tags**: Frontmatter tags for categorization
- **Metadata**: YAML frontmatter for tracking

---

## Security and Privacy

### Data Handling
- **No External Storage**: All data stays within Google ecosystem
- **User Context**: Runs with user's permissions
- **OAuth Authorization**: Standard Google OAuth 2.0
- **Audit Logging**: All actions logged to Stackdriver

### Permissions Required
- Google Drive (read files, update metadata)
- Google Contacts (full access for sync)
- Google Sheets (settings sheet only)
- Apps Script (trigger management)

---

## Limitations

### Platform Constraints
- **Execution Time**: 6 minutes maximum per run
- **Daily Quota**: 90 minutes total execution time
- **API Limits**: Subject to Google API quotas
- **Stateless**: No persistent in-memory state

### Functional Limitations
- **One-Way Sync**: Obsidian → Google (not reverse)
- **Polling-Based**: Trigger-based, not real-time
- **Single User**: Per-user deployment, not multi-tenant
- **Text-Only**: No image/attachment sync

---

## Getting Started

### For Users
1. See [README.md](../README.md) for complete setup instructions
2. Configure Google Apps Script project
3. Enable People API in Cloud Console
4. Deploy script with Clasp
5. Configure settings in Google Sheet

### For Developers
1. See [Development Guide](./development-guide.md) for setup
2. Clone repository and install dependencies
3. Run tests: `npm test`
4. Make changes and build: `npm run build`
5. Deploy to development: `npm run deploy`

### For Operations
1. See [Deployment Guide](./deployment-guide.md) for deployment
2. Configure production environment
3. Set up monitoring in Cloud Console
4. Configure triggers for scheduled execution

---

## Documentation Index

### Generated Documentation
- **[Architecture](./architecture.md)** - Comprehensive system architecture
- **[Source Tree Analysis](./source-tree-analysis.md)** - Detailed file structure
- **[Development Guide](./development-guide.md)** - Developer setup and workflow
- **[Deployment Guide](./deployment-guide.md)** - Deployment procedures

### Existing Documentation
- **[README.md](../README.md)** - User documentation and features
- **[LICENSE](../LICENSE)** - Apache License 2.0

### Reference Materials
- Google Apps Script Documentation
- Google People API Reference
- Clasp Documentation
- TypeScript Handbook

---

## Support and Contribution

### Getting Help
1. Review existing documentation (start with README.md)
2. Check Google Apps Script execution logs
3. Enable debug logging in the application
4. Create issue in repository with details

### Contributing
1. Fork the repository
2. Create a feature branch
3. Add tests for new functionality
4. Run test suite: `npm test`
5. Submit pull request with clear description

### Best Practices
- Write tests for all new code
- Follow TypeScript strict mode
- Use ESLint and Prettier
- Add license headers to new files
- Update documentation for changes

---

## License

This project is licensed under the **Apache License 2.0**.

See [LICENSE](../LICENSE) file for full details.

Copyright 2023 Google LLC

---

## Contact and Links

### Project Resources
- Repository: (Add your repository URL)
- Issues: (Add your issues URL)
- Documentation: This `docs/` directory

### Related Projects
- [Obsidian](https://obsidian.md/) - Knowledge base application
- [Google Apps Script](https://developers.google.com/apps-script)
- [Google People API](https://developers.google.com/people)
- [Clasp](https://github.com/google/clasp)

---

**Last Updated:** 2026-01-30  
**Documentation Version:** 1.0  
**Project Version:** 0.0.0
