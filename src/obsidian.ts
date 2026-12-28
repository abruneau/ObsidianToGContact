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
    let value = line.slice(separatorIndex + 2).trim();
    if (!key || !value) return null;
    const preservedGeoLinks = new Map<string, string>();
    value = preserveGeoMarkdownLinks(value, preservedGeoLinks);
    value = removeBrackets(value);
    const values = value
      .split(',')
      .map(str => removeBrackets(str.trim()))
      .map(str => cleanUrl(str))
      .map(str => restorePreservedGeoMarkdownLinks(str, preservedGeoLinks));
    return { key, values };
  }

  function preserveGeoMarkdownLinks(
    input: string,
    preservedLinks: Map<string, string>
  ): string {
    return input.replace(/\[[^\]\n]+\]\(\s*geo:[^)]+\)/gi, match => {
      const token = `__PRESERVED_GEO_MARKDOWN_LINK_${preservedLinks.size}__`;
      preservedLinks.set(token, match);
      return token;
    });
  }

  function restorePreservedGeoMarkdownLinks(
    input: string,
    preservedLinks: Map<string, string>
  ): string {
    let output = input;
    preservedLinks.forEach((value, token) => {
      output = output.replace(token, value);
    });
    return output;
  }

  /**
   * Extracts clean text from Obsidian link format [[Text]].
   * If the input is not an Obsidian link, returns it unchanged.
   *
   * @param input - The string that may contain an Obsidian link
   * @returns The extracted text without the double brackets, or the original string if not a link
   * @example
   * // Returns "Globex"
   * extractObsidianLinkText("[[Globex]]")
   *
   * // Returns "Initech" (no change, not a link)
   * extractObsidianLinkText("Initech")
   *
   * // Returns "Team Name"
   * extractObsidianLinkText("[[Team Name]]")
   */
  export function extractObsidianLinkText(input: string): string {
    const match = input.match(/^\[\[(.+?)\]\]$/);
    if (match) {
      return match[1].trim();
    }
    return input;
  }

  /**
   * Removes single square brackets and parentheses from a string.
   * Preserves double square brackets (Obsidian links) intact.
   *
   * @param input - The string to clean
   * @returns The string with single brackets and parentheses removed, double brackets preserved
   * @example
   * // Returns "[[Obsidian]]" (preserved)
   * removeBrackets("[[Obsidian]]")
   *
   * // Returns "example" (single brackets removed)
   * removeBrackets("[example]")
   *
   * // Returns "example" (parentheses removed)
   * removeBrackets("(example)")
   */
  export function removeBrackets(input: string): string {
    // Remove single brackets and parentheses, but preserve double brackets [[...]]
    // Strategy: Replace single [ or ] that are NOT part of [[ or ]]
    return input.replace(/(?<!\[)\[(?!\[)|(?<!\])\](?!\])|[()]/g, '');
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
    private lineOffset = 0;
    private properties: Properties = new Properties([]);

    private file: GoogleAppsScript.Drive.File;
    private lines: string[];
    private savedContent: string;
    private hasProperties = false;
    private propertiesLineStart = -1;
    private propertiesLineEnd = -1;

    /**
     * Creates a new Contact instance from a Google Drive file.
     *
     * @param file - The Google Drive file containing the contact information
     * @throws {FileOperationError} If the file cannot be read
     * @throws {ContactParsingError} If the contact data cannot be parsed
     */
    constructor(file: GoogleAppsScript.Drive.File) {
      this.file = file;
      try {
        const content: string = file.getBlob().getDataAsString();
        this.savedContent = content;
        this.lines = content.split('\n');
        this.parseMarkdown();
      } catch (error: unknown) {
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
      this.properties = new Properties([]);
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
        .match(/^\s*(?:<!--[\s\S]*?-->\s*)?(?=---[ \t\r]*\n)/);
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
        const values = parseYamlStrings(match[2].trim(), items);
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

    /**
     * Gets the Google Contact ID.
     * @returns The Google Contact ID or undefined if not set
     */
    get id(): string | undefined {
      return this.properties.get('gcontact_id')?.values?.[0];
    }

    /**
     * Sets the Google Contact ID and updates the markdown file.
     *
     * This method checks if the Google Contact ID is already present in the file.
     * If it is, the method returns without making any changes.
     * If the file has properties, it inserts the Google Contact ID as the first property.
     * Otherwise, it creates a new properties section at the top of the file and adds the Google Contact ID.
     *
     * @param id - The Google Contact ID to set
     */
    set id(id: string | undefined) {
      const existing = this.properties.get('gcontact_id');
      if (existing) {
        if (existing.values?.[0] !== id) {
          existing.values = [id ?? ''];
        }
        return;
      }
      this.properties.set(
        'gcontact_id',
        [id ?? ''],
        this.propertiesLineStart + this.lineOffset + 1,
        true
      );
      this.lineOffset += 1;
    }

    /**
     * Gets the contact's email addresses.
     * @returns Array of email addresses or undefined if not set
     */
    get emails(): string[] | undefined {
      return this.properties
        .get('email')
        ?.values?.map(extractEmail)
        .filter(email => email);
    }

    /**
     * Sets the contact's email addresses and updates the markdown file.
     * @param emails - Array of email addresses to set
     */
    set emails(emails: string[] | undefined) {
      const currentEmails = this.properties.get('email');
      if (currentEmails) {
        currentEmails.values = emails;
        return;
      }
      this.properties.set(
        'email',
        emails,
        this.propertiesLineStart + this.lineOffset + 1,
        true
      );
      this.lineOffset += 1;
    }

    /**
     * Gets the contact's phone numbers.
     * @returns Array of phone numbers or undefined if not set
     */
    get phone(): string[] | undefined {
      return this.properties.get('phone')?.values;
    }

    /**
     * Sets the contact's phone numbers and updates the markdown file.
     * @param phone - Array of phone numbers to set
     */
    set phone(phone: string[] | undefined) {
      const currentPhone = this.properties.get('phone');
      if (currentPhone) {
        currentPhone.values = phone;
        return;
      }
      this.properties.set(
        'phone',
        phone,
        this.propertiesLineStart + this.lineOffset + 1,
        true
      );
      this.lineOffset += 1;
    }

    /**
     * Gets the contact's company names with clean text extracted from Obsidian links.
     * Extracts "Company" from "[[Company]]" format for use with Google Contacts API.
     * @returns Array of company names (clean text) or undefined if not set
     */
    get company(): string[] | undefined {
      const values = this.properties.get('company')?.values;
      if (!values) return undefined;
      return values.map(removeLinkBrackets);
    }

    /**
     * Sets the contact's company names and updates the markdown file.
     * Company names are wrapped in double brackets for Obsidian links.
     * @param company - Array of company names to set
     */
    set company(company: string[] | undefined) {
      const currentCompany = this.properties.get('company');
      if (currentCompany) {
        currentCompany.values = company?.map(c => `[[${c}]]`);
        return;
      }
      this.properties.set(
        'company',
        company?.map(c => `[[${c}]]`),
        this.propertiesLineStart + this.lineOffset + 1,
        true
      );
      this.lineOffset += 1;
    }

    /**
     * Gets the contact's role.
     * @returns The role or undefined if not set
     */
    get role(): string | undefined {
      return this.properties.get('role')?.values?.join(', ');
    }

    /**
     * Sets the contact's role and updates the markdown file.
     * @param role - The role to set
     */
    set role(role: string | undefined) {
      const currentRole = this.properties.get('role');
      if (currentRole) {
        currentRole.values = role === undefined ? undefined : [role];
        return;
      }
      this.properties.set(
        'role',
        role === undefined ? undefined : [role],
        this.propertiesLineStart + this.lineOffset + 1,
        true
      );
      this.lineOffset += 1;
    }

    /**
     * Gets the contact's team with clean text extracted from Obsidian links.
     * Extracts "Team" from "[[Team]]" format for use with Google Contacts API.
     * @returns The team (clean text) or undefined if not set
     */
    get team(): string | undefined {
      const value = this.properties.get('team')?.values?.join(', ');
      if (value === undefined) return undefined;
      return removeLinkBrackets(value);
    }

    /**
     * Sets the contact's team and updates the markdown file.
     * @param team - The team to set
     */
    set team(team: string | undefined) {
      const currentTeam = this.properties.get('team');
      if (currentTeam) {
        currentTeam.values = team === undefined ? undefined : [team];
        return;
      }
      this.properties.set(
        'team',
        team === undefined ? undefined : [team],
        this.propertiesLineStart + this.lineOffset + 1,
        true
      );
      this.lineOffset += 1;
    }

    /**
     * Gets the contact's LinkedIn URL.
     * @returns The LinkedIn URL or undefined if not set
     */
    get linkedin(): string | undefined {
      return this.properties.get('linkedin')?.values?.[0];
    }

    /**
     * Sets the contact's LinkedIn URL and updates the markdown file.
     * @param linkedin - The LinkedIn URL to set
     */
    set linkedin(linkedin: string | undefined) {
      const currentLinkedin = this.properties.get('linkedin');
      if (currentLinkedin) {
        currentLinkedin.values =
          linkedin === undefined ? undefined : [linkedin];
        return;
      }
      this.properties.set(
        'linkedin',
        linkedin === undefined ? undefined : [linkedin],
        this.propertiesLineStart + this.lineOffset + 1,
        true
      );
      this.lineOffset += 1;
    }

    /**
     * Gets the contact's manager with clean text extracted from Obsidian links.
     * Extracts "Manager" from "[[Manager]]" format for use with Google Contacts API.
     * @returns The manager (clean text) or undefined if not set
     */
    get manager(): string | undefined {
      const value = this.properties.get('manager')?.values?.join(', ');
      if (value === undefined) return undefined;
      return removeLinkBrackets(value);
    }

    /**
     * Sets the contact's manager and updates the markdown file.
     * @param manager - The manager to set
     */
    set manager(manager: string | undefined) {
      const currentManager = this.properties.get('manager');
      if (currentManager) {
        currentManager.values = manager === undefined ? undefined : [manager];
        return;
      }
      this.properties.set(
        'manager',
        manager === undefined ? undefined : [manager],
        this.propertiesLineStart + this.lineOffset + 1,
        true
      );
      this.lineOffset += 1;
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
     * @throws {FileOperationError} If the file cannot be written
     */
    save(): void {
      const content = this.lines.join('\n');
      if (content === this.savedContent) return;
      try {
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
      raw = inline.slice(1, -1).split(',');
    } else if (inline) {
      raw = [inline];
    }
    return raw
      .map(value => cleanUrl(value.trim().replace(/^(["'])(.*)\1$/, '$2')))
      .filter(value => value && value !== '{}' && value !== 'null');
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
    return /^[[\]{}"'#&*!|>%@`]|^[+0]\d+$|: |:$| #/.test(value)
      ? JSON.stringify(value)
      : value;
  }

  function replaceBodyValue(line: string, value: string): string {
    const lineBreak = line.endsWith('\r') ? '\r' : '';
    return (
      `${line.slice(0, line.indexOf('::') + 2)} ${value}`.trimEnd() + lineBreak
    );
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
  function extractEmail(value: string): string {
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

    constructor(properties: Property[]) {
      properties.forEach(property => this.add(property));
    }

    get(key: string): Property | undefined {
      return this.properties.get(key.toLowerCase());
    }

    add(property: Property): void {
      this.properties.set(property.key.toLowerCase(), property);
    }

    set(
      key: string,
      values: string[] | undefined,
      line: number,
      isFrontmatter = false
    ): void {
      this.add(new Property(key, values, line, isFrontmatter));
    }
  }
}

export { Obsidian };
