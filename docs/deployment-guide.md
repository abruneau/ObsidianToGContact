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
# Deployment Guide

**Project:** ObsidianToGContact  
**Type:** Google Apps Script Backend Application  
**Last Updated:** 2026-01-30

---

## Overview

This application deploys to Google Apps Script using the Clasp command-line tool. The deployment process bundles TypeScript code into a single JavaScript file and uploads it to Google's serverless infrastructure.

---

## Deployment Architecture

### Infrastructure Components

```
┌─────────────────────────────────────────────────────────────┐
│                     Google Workspace                         │
│  ┌────────────────┐  ┌──────────────┐  ┌─────────────────┐ │
│  │  Google Sheet  │  │ Google Apps  │  │  Google Drive   │ │
│  │  (Settings UI) │◄─┤   Script     │─►│ (Contact Files) │ │
│  └────────────────┘  │  (Runtime)   │  └─────────────────┘ │
│                      └──────┬───────┘                        │
│                             │                                │
│                             ▼                                │
│                    ┌─────────────────┐                       │
│                    │ Google People   │                       │
│                    │ API (Contacts)  │                       │
│                    └─────────────────┘                       │
└─────────────────────────────────────────────────────────────┘
                             ▲
                             │ clasp push
                             │
                    ┌────────┴────────┐
                    │  Local Build    │
                    │  (dist/)        │
                    └─────────────────┘
```

### Runtime Configuration

- **Engine**: V8 JavaScript runtime
- **Target**: ES2020 (compiled from TypeScript)
- **Timezone**: Europe/Paris (configurable in `appsscript.json`)
- **Execution Limit**: 6 minutes per execution (Google Apps Script limit)
- **Logging**: Stackdriver/Cloud Logging enabled

---

## Prerequisites

### Required Accounts and Permissions

1. **Google Workspace Account** with:
   - Apps Script project creation permissions
   - Google Cloud Console access
   - Drive, Contacts, Sheets access

2. **Google Cloud Project** with enabled APIs:
   - People API (v1)
   - Google Drive API
   - Google Sheets API
   - Apps Script API (for Clasp)

3. **OAuth Consent Screen** configured with required scopes

---

## Deployment Environments

### Development Environment

**Purpose:** Testing and development  
**Script ID:** Configured in `.clasp.json`  
**Parent Sheet:** Development configuration sheet

```bash
# Deploy to development
npm run deploy
```

**Steps:**
1. Runs test suite (`npm test`)
2. Builds project (`npm run build`)
3. Pushes to Google Apps Script (`clasp push -f`)

**When to use:**
- Testing new features
- Bug fixes
- Experimental changes
- Before production deployment

### Production Environment

**Purpose:** Live production use  
**Script ID:** Configured in `.clasp-prod.json`  
**Parent Sheet:** Production configuration sheet

```bash
# Deploy to production
npm run deploy:prod
```

**Steps:**
1. Runs linting (`npm run lint`)
2. Runs test suite (`npm test`)
3. Builds project (`npm run build`)
4. Copies `.clasp-prod.json` to `.clasp.json`
5. Pushes to Google Apps Script (`clasp push`)

**When to use:**
- Releasing stable versions
- Production bug fixes (after dev testing)
- Major version deployments

---

## Initial Deployment Setup

### 1. Create Google Apps Script Project

**Option A: Create New Project**
```bash
# Login to Google account
npx clasp login

# Create new Apps Script project bound to a Google Sheet
npx clasp create --type sheets --title "Obsidian to Google Contacts Sync"

# This creates .clasp.json with scriptId and parentId
```

**Option B: Use Existing Project**
```bash
# Create .clasp.json manually
{
  "scriptId": "YOUR_SCRIPT_ID_HERE",
  "rootDir": "dist",
  "parentId": "YOUR_GOOGLE_SHEET_ID_HERE"
}
```

To find Script ID:
1. Open script.google.com
2. Open your project
3. Go to Project Settings
4. Copy the Script ID

### 2. Configure OAuth and APIs

#### Enable People API
1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Select your project (or create one)
3. Navigate to **APIs & Services** > **Library**
4. Search "People API" and click **Enable**

#### Configure OAuth Consent Screen
1. Go to **APIs & Services** > **OAuth consent screen**
2. Configure app information
3. Add test users (for development)
4. Add required scopes:
   - `https://www.googleapis.com/auth/drive`
   - `https://www.googleapis.com/auth/contacts`
   - `https://www.googleapis.com/auth/script.scriptapp`
   - `https://www.googleapis.com/auth/spreadsheets.currentonly`

### 3. Deploy Application

```bash
# First deployment
npm run build
npx clasp push

# Open in Apps Script Editor
npx clasp open
```

### 4. Create Settings Sheet

The application creates a Settings sheet automatically on first run with:

| Setting | Description | Default |
|---------|-------------|---------|
| `FOLDER` | Google Drive folder ID with contact files | Required |
| `BATCH_SIZE` | Files to process per batch | 20 |
| `RESET` | Reset all properties (Yes/No) | No |

**To get Folder ID:**
1. Open Google Drive
2. Navigate to your Obsidian contacts folder
3. Copy ID from URL: `https://drive.google.com/drive/folders/FOLDER_ID_HERE`
4. Paste into Settings sheet

### 5. Authorize Script

1. Open the Google Sheet with the script
2. A custom menu "Contact Sync" will appear
3. Click any menu item to trigger authorization
4. Follow OAuth prompts to grant permissions
5. Verify all scopes are approved

---

## Deployment Process Details

### Build Pipeline

```
Source Files (TypeScript)
        │
        ▼
┌───────────────────┐
│ TypeScript Compile │ (ES2020 target)
└─────────┬─────────┘
          │
          ▼
┌───────────────────┐
│   Rollup Bundle    │ (Single file)
└─────────┬─────────┘
          │
          ▼
┌───────────────────┐
│  Code Cleanup      │ (Remove comments)
└─────────┬─────────┘
          │
          ▼
┌───────────────────┐
│ License Injection  │ (Add headers)
└─────────┬─────────┘
          │
          ▼
┌───────────────────┐
│ Prettier Format    │ (Code formatting)
└─────────┬─────────┘
          │
          ▼
    dist/index.js
    dist/appsscript.json
          │
          ▼
┌───────────────────┐
│   clasp push       │ (Upload to Apps Script)
└───────────────────┘
```

### Files Deployed

After running `npm run build`, the `dist/` directory contains:

- **index.js** - Bundled application code (single file)
- **appsscript.json** - Apps Script manifest

These files are uploaded to Google Apps Script via Clasp.

---

## Deployment Commands Reference

### Basic Deployment

```bash
# Deploy to development (with tests)
npm run deploy

# Deploy to production (with lint + tests)
npm run deploy:prod
```

### Manual Deployment Steps

```bash
# 1. Clean build artifacts
npm run clean

# 2. Run linting
npm run lint

# 3. Run tests
npm test

# 4. Build project
npm run build

# 5. Deploy (choose one)
npx clasp push           # Push without overwrite confirmation
npx clasp push -f        # Force push (overwrite)
```

### Verification

```bash
# Open Apps Script editor in browser
npx clasp open

# View deployment versions
npx clasp versions

# View current deployment info
npx clasp deployments
```

---

## Production Deployment Checklist

Before deploying to production:

- [ ] All tests passing (`npm test`)
- [ ] Code linted (`npm run lint`)
- [ ] Changes tested in development environment
- [ ] Breaking changes documented
- [ ] Settings sheet requirements updated (if applicable)
- [ ] OAuth scopes verified (if changed)
- [ ] `.clasp-prod.json` configured correctly
- [ ] Production Google Sheet ID confirmed
- [ ] Backup of current production version taken

### Deployment Steps

```bash
# 1. Verify tests
npm test

# 2. Test in development first
npm run deploy

# 3. Verify in dev environment
# (manually test in development Google Sheet)

# 4. Deploy to production
npm run deploy:prod

# 5. Verify in production
# (check production Google Sheet)

# 6. Monitor logs
# (check Cloud Logging for errors)
```

---

## Rollback Procedure

If a deployment causes issues:

### Method 1: Revert via Apps Script Editor

1. Open Apps Script editor: `npx clasp open`
2. Click **File** > **Version history**
3. Select previous working version
4. Click **Restore this version**

### Method 2: Redeploy Previous Version

```bash
# 1. Checkout previous git commit
git checkout <previous-commit-hash>

# 2. Deploy
npm run deploy:prod

# 3. Return to latest
git checkout main
```

### Method 3: Use Clasp Versions

```bash
# List versions
npx clasp versions

# View specific version
npx clasp version <version-number>

# Deploy specific version (manual in Apps Script Editor)
```

---

## Monitoring and Logging

### View Execution Logs

**In Apps Script Editor:**
1. Open Apps Script editor: `npx clasp open`
2. Click **Executions** in left sidebar
3. View recent executions, duration, and status
4. Click execution for detailed logs

**In Google Cloud Console:**
1. Go to [Cloud Logging](https://console.cloud.google.com/logs)
2. Select your project
3. Filter by "apps-script-audit"
4. View structured logs with full context

### Log Levels

The application uses custom logger (`src/logger.ts`):
- **INFO**: Normal operations, successful syncs
- **ERROR**: Error conditions with details
- **DEBUG**: Detailed debugging information

### Monitoring Triggers

View scheduled executions:
1. Apps Script Editor > **Triggers** (clock icon)
2. See all configured triggers
3. View execution history

---

## Configuration Management

### Runtime Configuration (Google Sheets)

**Settings Sheet Fields:**

| Setting | Type | Purpose | Example |
|---------|------|---------|---------|
| `FOLDER` | String | Drive folder ID | `1Abc...123` |
| `BATCH_SIZE` | Number | Files per batch | `20` |
| `RESET` | String | Reset flag | `No` |

**To modify settings:**
1. Open parent Google Sheet
2. Navigate to "Settings" sheet
3. Edit values directly
4. Script reads on next execution

### Build-time Configuration

**appsscript.json:**
- OAuth scopes
- Advanced services (People API)
- Exception logging
- Timezone
- Runtime version

**To modify:**
1. Edit `appsscript.json`
2. Rebuild and redeploy
3. Re-authorize if scopes changed

---

## Troubleshooting Deployments

### Issue: `clasp push` fails with authentication error

**Solution:**
```bash
# Re-authenticate
npx clasp logout
npx clasp login

# Retry push
npx clasp push
```

### Issue: OAuth authorization fails in Google Sheet

**Causes:**
- OAuth consent screen not configured
- Missing scopes in Cloud Console
- App not verified for external users

**Solution:**
1. Verify all scopes in Cloud Console
2. Add test users to OAuth consent screen
3. Check People API is enabled
4. Re-authorize script

### Issue: Script times out (6-minute limit)

**Solution:**
- Reduce `BATCH_SIZE` in Settings sheet
- Optimize code for faster execution
- Use time-driven triggers for continuation

### Issue: Deployment succeeds but script errors

**Diagnosis:**
1. Check Cloud Logging for errors
2. View execution logs in Apps Script
3. Test individual functions in editor

**Common causes:**
- Missing OAuth permissions
- API not enabled
- Invalid settings in Google Sheet
- Drive folder not accessible

---

## Security Considerations

### OAuth Scopes
- Use minimal required scopes
- Document why each scope is needed
- Review before adding new scopes

### API Keys
- No API keys stored in code
- OAuth handles authentication
- Service accounts not used

### Data Privacy
- Processes user's Drive and Contacts
- No external data transmission
- Logs may contain contact names (PII)
- Cloud Logging retention policies apply

### Access Control
- Restrict Apps Script project access
- Limit Sheet sharing
- Use separate dev/prod environments
- Monitor execution logs

---

## Performance Optimization

### Batch Processing
- Default batch size: 20 files
- Adjust based on file size and complexity
- Monitor execution time (< 6 minutes)

### API Quotas
- People API: 90 requests/minute/user
- Drive API: 1000 requests/100 seconds/user
- Script implements batching to stay within limits

### Execution Triggers
- Time-driven triggers for scheduled execution
- Continuation logic for large datasets
- State management via Script Properties

---

## Additional Resources

- [Clasp Documentation](https://github.com/google/clasp)
- [Apps Script Deployment Guide](https://developers.google.com/apps-script/guides/deployments)
- [Apps Script Quotas](https://developers.google.com/apps-script/guides/services/quotas)
- [OAuth 2.0 for Apps Script](https://developers.google.com/apps-script/guides/services/authorization)
- [Cloud Logging for Apps Script](https://cloud.google.com/logging/docs/view/apps-script)

---

## Support

For deployment issues:
1. Check Cloud Logging for detailed errors
2. Verify all prerequisites are met
3. Test in development environment first
4. Review this guide for troubleshooting steps
5. Create an issue in the repository with deployment logs
