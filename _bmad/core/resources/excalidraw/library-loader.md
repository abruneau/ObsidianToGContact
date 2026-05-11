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
# External Library Loader

**Status:** Placeholder for future implementation

## Purpose

Load external .excalidrawlib files from <https://libraries.excalidraw.com> or custom sources.

## Planned Capabilities

- Load libraries by URL
- Load libraries from local files
- Merge multiple libraries
- Filter library components
- Cache loaded libraries

## API Reference

Will document how to use:

- `importLibrary(url)` - Load library from URL
- `loadSceneOrLibraryFromBlob()` - Load from file
- `mergeLibraryItems()` - Combine libraries

## Usage Example

```yaml
# Future workflow.yaml structure
libraries:
  - url: 'https://libraries.excalidraw.com/libraries/...'
    filter: ['aws', 'cloud']
  - path: '{project-root}/_data/custom-library.excalidrawlib'
```

## Implementation Notes

This will be developed when agents need to leverage the extensive library ecosystem available at <https://libraries.excalidraw.com>.

Hundreds of pre-built component libraries exist for:

- AWS/Cloud icons
- UI/UX components
- Business diagrams
- Mind map shapes
- Floor plans
- And much more...

## User Configuration

Future: Users will be able to configure favorite libraries in their BMAD config for automatic loading.
