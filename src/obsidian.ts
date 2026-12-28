/**
 * Copyright 2023 Google LLC
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *       http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
import { ContactParsingError, FileOperationError } from './errors';

const CONTACT_FIELDS = [
  'email',
  'phone',
  'company',
  'role',
  'team',
  'linkedin',
  'manager',
];

namespace Obsidian {
  /**
   * Extracts a contact attribute from a markdown line.
   * The line should be in the format "Key:: Value" where Value can be a comma-separated list.
   *
   * @param line - The markdown line to parse
   * @returns An object containing the key and values, or null if the line is invalid
   * @example
   * // Returns { key: "email", values: ["john@example.com"] }
   * extractContactAttribute("Email:: john@example.com")
   *
   * // Returns { key: "phone", values: ["+1234567890", "+0987654321"] }
   * extractContactAttribute("Phone:: +1234567890, +0987654321")
   */
  export function extractContactAttribute(line: string): {
    key: string;
    values: string[];
  } | null {
    const separatorIndex = line.indexOf('::');
    if (separatorIndex === -1) return null;

    const key = line.slice(0, separatorIndex).trim();
    const value = line.slice(separatorIndex + 2).trim();
    if (!key || !value) return null;
    const values = resolveMarkdownLinks(key, value)
      .split(',')
      .map(str => removeBrackets(str.trim()))
      .map(str => cleanUrl(str));
    return { key, values };
  }

  /**
   * Removes single square brackets, and parentheses around the whole string.
   * Preserves double square brackets (Obsidian links) intact.
   *
   * @param input - The string to clean
   * @returns The string without them, double brackets preserved
   * @example
   * // Returns "[[Obsidian]]" (preserved)
   * removeBrackets("[[Obsidian]]")
   *
   * // Returns "example" (single brackets removed)
   * removeBrackets("[example]")
   *
   * // Returns "example" (parentheses removed)
   * removeBrackets("(example)")
   *
   * // Returns "Engineer (contract)" (preserved)
   * removeBrackets("Engineer (contract)")
   */
  export function removeBrackets(input: string): string {
    return input
      .replace(/^\(([^()]*)\)$/, '$1')
      .replace(/(?<!\[)\[(?!\[)|(?<!\])\](?!\])/g, '');
  }

  /**
   * Replaces [text](url) links by the part the field needs: the URL for
   * LinkedIn, the address or number of mailto: and tel: links, else the text.
   */
  function resolveMarkdownLinks(key: string, value: string): string {
    return value.replace(
      /(?<!\[)\[([^[\]]+)\]\(\s*([^()\s]+)\s*\)/g,
      (_link, text, url) => {
        if (/^(mailto|tel):/i.test(url)) return url.replace(/^\w+:/, '');
        return key.toLowerCase() === 'linkedin' ? url : text;
      }
    );
  }

  /**
   * Cleans a URL string by removing angle brackets.
   *
   * @param url - The URL string to clean
   * @returns The cleaned URL string
   * @example
   * // Returns "https://example.com"
   * cleanUrl("<https://example.com>")
   */
  export function cleanUrl(url: string): string {
    return url.replace(/^<|\/?>$/g, '');
  }

  /**
   * Represents a contact from an Obsidian markdown file.
   * Handles parsing and updating contact information in markdown format.
   */
  export class Contact {
    name!: string;
    private properties: Properties = new Properties();

    private file: GoogleAppsScript.Drive.File;
    private lines: string[];
    private lineBreak: string;
    private savedContent: string;
    private hasProperties = false;
    private propertiesLineStart = -1;
    private propertiesLineEnd = -1;

    /**
     * Creates a new Contact instance from a Google Drive file.
     *
     * @param file - The Google Drive file containing the contact information
     * @throws {FileOperationError} If the file cannot be read
     * @throws {ContactParsingError} If the note has no name
     */
    constructor(file: GoogleAppsScript.Drive.File) {
      this.file = file;
      try {
        const content: string = file.getBlob().getDataAsString();
        this.savedContent = content;
        this.lineBreak = content.includes('\r\n') ? '\r\n' : '\n';
        this.lines = content.split(/\r?\n/);
        this.parseMarkdown();
      } catch (error: unknown) {
        if (error instanceof ContactParsingError) throw error;
        throw new FileOperationError(
          `Failed to read file: ${error instanceof Error ? error.message : String(error)}`,
          file.getName(),
          'read'
        );
      }
    }

    /**
     * Reads the contact name from the first level-1 heading, and the contact
     * fields from the frontmatter and the `Key:: value` lines.
     *
     * @throws {ContactParsingError} If the note has no name
     */
    parseMarkdown(): void {
      this.name = '';
      this.properties = new Properties();
      this.locateFrontmatter();
      this.parseFrontMatter();

      for (let i = this.propertiesLineEnd + 1; i < this.lines.length; i++) {
        const line = this.lines[i];
        const heading = line.match(/^\s*#(?:\s+(.*))?$/);
        if (heading && !this.name) {
          this.name = (heading[1] ?? '').trim();
          if (!this.name) break;
          continue;
        }
        const separatorIndex = line.indexOf('::');
        if (separatorIndex === -1) continue;
        const key = line.slice(0, separatorIndex).trim();
        if (!CONTACT_FIELDS.includes(key.toLowerCase())) continue;
        this.addParsedProperty(
          new Property(key, extractContactAttribute(line)?.values, i)
        );
      }

      if (!this.name) {
        throw new ContactParsingError(
          'Contact name cannot be empty: add a "# Name" heading',
          this.file.getName()
        );
      }
    }

    private locateFrontmatter(): void {
      const opening = this.lines
        .join('\n')
        .match(/^\s*(?:<!--[\s\S]*?-->\s*)?(?=---[ \t]*\n)/);
      const start = opening ? opening[0].split('\n').length - 1 : -1;
      const end = this.lines.findIndex(
        (line, i) => i > start && line.trim() === '---'
      );
      this.hasProperties = start !== -1 && end !== -1;
      this.propertiesLineStart = this.hasProperties ? start : -1;
      this.propertiesLineEnd = this.hasProperties ? end : -1;
    }

    /**
     * Reads the contact fields of the frontmatter. Values stay as written:
     * a YAML parser would turn 0639984467 into a number and [[Acme]] into a list.
     */
    parseFrontMatter(): void {
      if (!this.hasProperties) return;
      const indent = this.lines[this.propertiesLineStart].search(/\S/);

      for (
        let i = this.propertiesLineStart + 1;
        i < this.propertiesLineEnd;
        i++
      ) {
        const match = this.lines[i].slice(indent).match(/^([\w-]+):(.*)$/);
        if (!match) continue;
        const key = match[1];
        if (![...CONTACT_FIELDS, 'gcontact_id'].includes(key.toLowerCase())) {
          continue;
        }
        let lineEnd = i;
        while (/^\s*-\s/.test(this.lines[lineEnd + 1])) lineEnd++;
        const items = this.lines
          .slice(i + 1, lineEnd + 1)
          .map(line => line.replace(/^\s*-\s+/, ''));
        const values = parseYamlStrings(match[2].trim(), items).map(value =>
          resolveMarkdownLinks(key, value)
        );
        this.addParsedProperty(new Property(key, values, i, true, lineEnd));
      }
    }

    /**
     * Keeps the first line that has a value when a field is repeated.
     */
    private addParsedProperty(property: Property): void {
      if (this.properties.get(property.key)?.values?.length) return;
      property.savedValues = JSON.stringify(property.values ?? []);
      this.properties.add(property);
    }

    get id(): string | undefined {
      return this.properties.get('gcontact_id')?.values?.[0];
    }

    set id(id: string | undefined) {
      this.setValues('gcontact_id', [id ?? '']);
    }

    get emails(): string[] | undefined {
      const values = this.properties.get('email')?.values;
      return (
        values && [...new Set(values.map(extractEmail))].filter(email => email)
      );
    }

    set emails(emails: string[] | undefined) {
      this.setValues('email', emails);
    }

    get phone(): string[] | undefined {
      return this.properties.get('phone')?.values;
    }

    set phone(phone: string[] | undefined) {
      this.setValues('phone', phone);
    }

    /** Company names without the [[ ]] they are written with in the note. */
    get company(): string[] | undefined {
      return this.properties.get('company')?.values?.map(removeLinkBrackets);
    }

    set company(company: string[] | undefined) {
      this.setValues(
        'company',
        company?.map(name => `[[${name}]]`)
      );
    }

    get role(): string | undefined {
      return this.getText('role');
    }

    set role(role: string | undefined) {
      this.setText('role', role);
    }

    /** Team name without the [[ ]] of a link. */
    get team(): string | undefined {
      const team = this.getText('team');
      return team && removeLinkBrackets(team);
    }

    set team(team: string | undefined) {
      this.setText('team', team);
    }

    get linkedin(): string | undefined {
      return this.properties.get('linkedin')?.values?.[0];
    }

    set linkedin(linkedin: string | undefined) {
      this.setText('linkedin', linkedin);
    }

    /** Manager name without the [[ ]] of a link. */
    get manager(): string | undefined {
      const manager = this.getText('manager');
      return manager && removeLinkBrackets(manager);
    }

    set manager(manager: string | undefined) {
      this.setText('manager', manager);
    }

    private getText(key: string): string | undefined {
      return this.properties.get(key)?.values?.join(', ');
    }

    private setText(key: string, text: string | undefined): void {
      this.setValues(key, text === undefined ? undefined : [text]);
    }

    /**
     * Changes a field where the note has it, or adds it to the frontmatter.
     */
    private setValues(key: string, values: string[] | undefined): void {
      const existing = this.properties.get(key);
      if (existing) {
        existing.values = values;
      } else {
        this.properties.add(new Property(key, values, -1, true));
      }
    }

    /**
     * Writes changed fields to their own lines and leaves every other line as is.
     */
    update(): void {
      const properties = Array.from(this.properties.properties.values());
      const added = properties.filter(
        p => p.savedValues === undefined && p.values?.length
      );
      const existing = properties
        .filter(p => p.savedValues !== undefined)
        .sort((a, b) => b.line - a.line);

      for (const property of existing) {
        const changed =
          JSON.stringify(property.values ?? []) !== property.savedValues;
        const line = this.lines[property.line];
        if (!property.isFrontmatter) {
          this.lines[property.line] = changed
            ? replaceBodyValue(line, (property.values ?? []).join(', '))
            : normalizeBodyLine(line);
        } else if (changed) {
          this.lines.splice(
            property.line,
            property.lineEnd - property.line + 1,
            ...formatFrontmatterProperty(property, line.search(/\S/))
          );
        }
      }

      if (added.length > 0) {
        this.locateFrontmatter();
        const indent = this.hasProperties
          ? this.lines[this.propertiesLineStart].search(/\S/)
          : 0;
        const newLines = added.flatMap(p =>
          formatFrontmatterProperty(p, indent)
        );
        if (this.hasProperties) {
          this.lines.splice(this.propertiesLineEnd, 0, ...newLines);
        } else {
          this.lines.unshift('---', ...newLines, '---', '');
        }
      }

      this.parseMarkdown();
    }

    /**
     * Saves the contact information back to the markdown file.
     * An unchanged note is not written, so its modification date stays the same.
     * @throws {FileOperationError} If the file cannot be written, or was edited since it was read
     */
    save(): void {
      const content = this.lines.join(this.lineBreak);
      if (content === this.savedContent) return;
      try {
        if (this.file.getBlob().getDataAsString() !== this.savedContent) {
          throw new Error('the note was edited during the sync');
        }
        this.file.setContent(content);
        this.savedContent = content;
      } catch (error: unknown) {
        throw new FileOperationError(
          `Failed to save file: ${error instanceof Error ? error.message : String(error)}`,
          this.file.getName(),
          'write'
        );
      }
    }
  }

  function removeLinkBrackets(value: string): string {
    return value.replace(/\[\[([^\]|]*\|)?|\]\]/g, '');
  }

  function parseYamlStrings(inline: string, items: string[]): string[] {
    let raw = items;
    if (/^\[(?!\[).*\]$/.test(inline)) {
      raw = splitInlineList(inline.slice(1, -1));
    } else if (inline) {
      raw = [inline];
    }
    return raw
      .map(value => value.trim())
      .filter(value => value !== '{}' && value !== 'null')
      .map(value => cleanUrl(unquoteYamlString(value)))
      .filter(value => value);
  }

  function splitInlineList(list: string): string[] {
    const items = list.matchAll(/\s*("(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^,]+)/g);
    return Array.from(items, item => item[1]);
  }

  function unquoteYamlString(value: string): string {
    if (/^'.*'$/.test(value)) return value.slice(1, -1).replace(/''/g, "'");
    if (!/^".*"$/.test(value)) return value;
    try {
      return JSON.parse(value);
    } catch {
      return value.slice(1, -1);
    }
  }

  function formatFrontmatterProperty(
    property: Property,
    indent: number
  ): string[] {
    const pad = ' '.repeat(indent);
    const values = (property.values ?? []).map(quoteYamlString);
    if (values.length > 1) {
      return [
        `${pad}${property.key}:`,
        ...values.map(value => `${pad}  - ${value}`),
      ];
    }
    return [`${pad}${property.key}: ${values[0] ?? ''}`.trimEnd()];
  }

  /**
   * Quotes text that YAML would read as something else, such as [[links]] or
   * phone numbers starting with + or 0.
   */
  function quoteYamlString(value: string): string {
    return /^[[\]{}"'#&*!|>%@`]|^[-?] |^[+0]\d+$|^(null|true|false|~)$|: |:$| #/.test(
      value
    )
      ? JSON.stringify(value)
      : value;
  }

  function replaceBodyValue(line: string, value: string): string {
    return `${line.slice(0, line.indexOf('::') + 2)} ${value}`.trimEnd();
  }

  function normalizeBodyLine(line: string): string {
    const value = line.slice(line.indexOf('::') + 2).trim();
    if (!value) return line;
    return replaceBodyValue(
      line,
      value
        .split(',')
        .map(part => part.trim())
        .map(part => (/^<[^<>]*>$/.test(part) ? cleanUrl(part) : part))
        .join(', ')
    );
  }

  /**
   * Finds the address in values such as "a@x.commailto:a@x.com", which is what
   * a [a@x.com](mailto:a@x.com) link becomes once its brackets are removed.
   */
  export function extractEmail(value: string): string {
    const address = value.split('mailto:').slice(-1)[0];
    return address.match(/[^\s<>()[\]:?]+@[^\s<>()[\]:?]+/)?.[0] ?? '';
  }

  export class Property {
    /** JSON of the values in the note, or undefined if the field is not in it. */
    savedValues: string | undefined;

    constructor(
      public key: string,
      public values: string[] | undefined,
      public line: number,
      public isFrontmatter = false,
      public lineEnd = line
    ) {}
  }

  export class Properties {
    properties: Map<string, Property> = new Map();

    get(key: string): Property | undefined {
      return this.properties.get(key.toLowerCase());
    }

    add(property: Property): void {
      this.properties.set(property.key.toLowerCase(), property);
    }
  }
}

export { Obsidian };
