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
# Development Guide

**Project:** ObsidianToGContact  
**Type:** Google Apps Script Backend Application  
**Last Updated:** 2026-01-30

---

## Prerequisites

### Required Software
- **Node.js**: >= 22.0.0 (specified in package.json engines)
- **npm**: Latest version (bundled with Node.js)
- **Git**: For version control

### Required Accounts
- **Google Workspace Account**: With access to Google Apps Script
- **Google Cloud Console Access**: For enabling APIs and managing OAuth
- **Google Drive**: Folder with Obsidian contact files
- **Google Contacts**: Target for sync operations

---

## Initial Setup

### 1. Clone the Repository

```bash
git clone <repository-url>
cd ObsidianToGContact
```

### 2. Install Dependencies

```bash
npm install
```

This installs all required packages including:
- TypeScript 5.8.3
- Rollup bundler
- Jest testing framework
- Clasp (Google Apps Script CLI)
- ESLint and Prettier
- Type definitions for Google Apps Script

### 3. Configure Google Apps Script

#### Enable Google People API
1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Select or create a project
3. Navigate to **APIs & Services** > **Library**
4. Search for "People API" and enable it

#### Configure OAuth Scopes
The following scopes are required (defined in `appsscript.json`):
- `https://www.googleapis.com/auth/drive` - Access Google Drive files
- `https://www.googleapis.com/auth/contacts` - Manage Google Contacts
- `https://www.googleapis.com/auth/script.scriptapp` - Script management
- `https://www.googleapis.com/auth/spreadsheets.currentonly` - Settings sheet

#### Create Google Apps Script Project
1. Go to [script.google.com](https://script.google.com/)
2. Create a new project
3. Note the Script ID from the URL or project settings
4. Update `.clasp.json` with your Script ID

### 4. Configure Clasp (Deployment Tool)

#### First-time Clasp Setup
```bash
# Login to Google account
npx clasp login

# Create .clasp.json file (if not exists)
npx clasp create --type sheets --title "Obsidian to Google Contacts Sync"
```

#### Link to Existing Project
If you already have a Google Apps Script project:

```bash
# Update .clasp.json with your scriptId
{
  "scriptId": "YOUR_SCRIPT_ID_HERE",
  "rootDir": "dist"
}
```

---

## Development Workflow

### Running Tests

```bash
# Run all tests
npm test

# Run tests in watch mode (development)
npm test -- --watch

# Run tests with coverage
npm test -- --coverage
```

**Test Coverage:**
- `test/index.test.ts` - Main application logic
- `test/obsidian.test.ts` - Obsidian parsing (624 lines)
- `test/frontmatter.test.ts` - Frontmatter parsing (551 lines)
- `test/errors.test.ts` - Error handling

### Code Quality

```bash
# Lint and auto-fix code
npm run lint

# This runs:
# 1. License header check/add
# 2. ESLint with auto-fix
```

**Linting includes:**
- ESLint with TypeScript support
- Prettier formatting
- Google TypeScript Style (GTS)
- License header validation

### Building the Project

```bash
# Clean and build
npm run build
```

**Build process:**
1. `rimraf build dist` - Clean output directories
2. Rollup bundling with TypeScript compilation
3. Code cleanup (remove comments)
4. License header injection
5. Prettier formatting
6. Copy `appsscript.json` to dist/

**Output:**
- `dist/index.js` - Bundled application code
- `dist/appsscript.json` - Apps Script manifest

### Local Development Testing

Since this is a Google Apps Script project, true local testing is limited. However:

1. **Unit Tests**: Use Jest for testing individual modules
2. **Type Checking**: TypeScript catches errors during development
3. **Build Validation**: Build locally before deploying

```bash
# Validate everything locally
npm run lint && npm test && npm run build
```

---

## Deployment

### Development Deployment

```bash
npm run deploy
```

**Steps:**
1. Runs test suite
2. Builds the project
3. Deploys to Google Apps Script with `clasp push -f`

**Use for:** Testing changes in development environment

### Production Deployment

```bash
npm run deploy:prod
```

**Steps:**
1. Runs linting (with license checks)
2. Runs test suite
3. Builds the project
4. Copies `.clasp-prod.json` to `.clasp.json`
5. Deploys to Google Apps Script

**Use for:** Deploying to production environment

**Production Setup:**
Create a `.clasp-prod.json` file with production Script ID:
```json
{
  "scriptId": "PRODUCTION_SCRIPT_ID",
  "rootDir": "dist",
  "parentId": "PRODUCTION_SHEET_ID"
}
```

---

## Project Structure for Development

### Source Files (`src/`)

| File | Purpose | Key Exports |
|------|---------|-------------|
| `index.ts` | Main entry point | Exposed Google Apps Script functions |
| `obsidian.ts` | Obsidian parsing | Contact parsing and sync logic |
| `frontmatter.ts` | YAML parsing | Frontmatter extraction |
| `settings.ts` | Configuration | Settings management from Sheets |
| `logger.ts` | Logging | Logger utilities |
| `errors.ts` | Error handling | Custom error classes |

### Test Files (`test/`)

Each source file has a corresponding test file:
- Tests use Jest with `ts-jest` preset
- Test samples in `test/samples/`
- Run tests before every deployment

### Configuration Files

| File | Purpose | When to Modify |
|------|---------|----------------|
| `package.json` | Dependencies, scripts | Adding npm packages |
| `tsconfig.json` | TypeScript config | Changing compilation settings |
| `rollup.config.mjs` | Build pipeline | Modifying build process |
| `jest.config.json` | Test configuration | Changing test settings |
| `appsscript.json` | Apps Script manifest | Adding OAuth scopes or APIs |
| `.clasp.json` | Deployment target | Switching projects |

---

## Common Development Tasks

### Adding a New Feature

1. **Create/modify source file** in `src/`
2. **Add unit tests** in `test/`
3. **Update exports** in `index.ts` if needed
4. **Run tests**: `npm test`
5. **Build locally**: `npm run build`
6. **Deploy to dev**: `npm run deploy`
7. **Test in Google Sheets**

### Adding a New OAuth Scope

1. Edit `appsscript.json`
2. Add scope to `oauthScopes` array
3. Rebuild and redeploy
4. Re-authorize in Google Sheets

### Debugging

**In Google Apps Script Editor:**
1. Deploy code with `npm run deploy`
2. Open the Apps Script editor (script.google.com)
3. Use `Logger.log()` statements (from `logger.ts`)
4. View logs in Executions tab

**Using Stackdriver (Cloud Logging):**
- Enabled in `appsscript.json` with `"exceptionLogging": "STACKDRIVER"`
- View detailed logs in Google Cloud Console

### Working with Test Data

Sample contact files in `test/samples/`:
- `Jean-Paul Exemple.md`
- `Camille Exemple.md`

Add your own test files for edge cases:
```bash
# Create new test sample
touch test/samples/Your-Contact-Name.md
```

---

## Troubleshooting

### Common Issues

**Issue: `clasp push` fails**
- Solution: Run `clasp login` to re-authenticate
- Check `.clasp.json` has correct `scriptId`

**Issue: Tests failing after code changes**
- Run `npm test` to see specific failures
- Check TypeScript errors with `npx tsc --noEmit`

**Issue: Build errors**
- Clean build directories: `npm run clean`
- Reinstall dependencies: `rm -rf node_modules && npm install`

**Issue: OAuth permission errors in Apps Script**
- Verify all required scopes in `appsscript.json`
- Re-authorize the script in Google Sheets
- Check API is enabled in Cloud Console

---

## Best Practices

### Code Style
- Follow TypeScript strict mode (enabled in `tsconfig.json`)
- Use ESLint auto-fix: `npm run lint`
- Add license headers to new files (automated by `license-check-and-add`)

### Testing
- Write tests for all new functions
- Aim for high code coverage
- Test edge cases and error conditions
- Use sample contact files for integration tests

### Git Workflow
- Create feature branches for new work
- Run `npm run lint && npm test` before committing
- Write clear commit messages
- Test deployment in development before production

### Deployment
- **Always test locally first**: `npm test`
- **Deploy to dev before production**: `npm run deploy`
- **Use production deployment for releases**: `npm run deploy:prod`
- **Verify in Google Sheets** after deployment

---

## Environment Variables

This project uses **Google Sheets** for configuration instead of environment variables.

**Settings (configured in Google Sheet):**
- `FOLDER` - Google Drive folder ID containing contact files
- `BATCH_SIZE` - Number of files to process per batch (default: 20)
- `RESET` - Reset all properties flag (Yes/No)

**Script Properties (managed by application):**
- Processing state
- Last run timestamp
- Batch cursors

---

## Additional Resources

- [Google Apps Script Documentation](https://developers.google.com/apps-script)
- [Google People API Reference](https://developers.google.com/people)
- [Clasp Documentation](https://github.com/google/clasp)
- [TypeScript Documentation](https://www.typescriptlang.org/docs/)
- [Jest Testing Framework](https://jestjs.io/)

---

## Getting Help

1. Check existing tests for usage examples
2. Review README.md for feature documentation
3. Check Google Apps Script logs in Cloud Console
4. Enable debug logging in `logger.ts`
5. Create an issue in the repository with:
   - Error messages
   - Steps to reproduce
   - Configuration details (without sensitive data)
