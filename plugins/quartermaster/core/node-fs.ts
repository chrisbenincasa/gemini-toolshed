import { access, mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

import { projectSlug } from './events.ts'
import { projectEventsDirectory, quartermasterDirectory } from './store.ts'
import type { DirectoryEntry, FileSystem } from './store.ts'

export const nodeFileSystem = (): FileSystem => ({
  async read(path: string): Promise<string> {
    return readFile(path, 'utf8')
  },
  async write(path: string, text: string): Promise<void> {
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, text, 'utf8')
  },
  async exists(path: string): Promise<boolean> {
    try {
      await access(path)

      return true
    } catch {
      return false
    }
  },
  async list(path: string): Promise<DirectoryEntry[]> {
    try {
      const entries = await readdir(path, { withFileTypes: true })

      return entries.map(entry => ({
        name: entry.name,
        kind: entry.isDirectory() ? 'dir' : entry.isFile() ? 'file' : 'other',
      }))
    } catch {
      return []
    }
  },
})

export const defaultEventsDirectory = (cwd: string, pluginData?: string): string => {
  const data = pluginData?.trim()
  if (data) return join(data, 'events', projectSlug(cwd) || 'default')

  return projectEventsDirectory(cwd)
}

export const defaultImpressionsPath = (cwd: string, pluginData?: string): string => {
  const data = pluginData?.trim()
  if (data) return join(data, 'impressions', `${projectSlug(cwd) || 'default'}.jsonl`)

  return `${quartermasterDirectory(cwd)}/impressions.jsonl`
}

const skillNamesIn = async (files: FileSystem, skillsDir: string, prefix?: string): Promise<string[]> => {
  if (!(await files.exists(skillsDir))) return []
  const entries = await files.list(skillsDir)
  const names: string[] = []
  for (const entry of entries) {
    if (entry.kind !== 'dir') continue
    if (await files.exists(join(skillsDir, entry.name, 'SKILL.md'))) {
      names.push(prefix ? `${prefix}:${entry.name}` : entry.name)
    }
  }

  return names
}

const pluginSkillNamesIn = async (files: FileSystem, pluginsDir: string): Promise<string[]> => {
  if (!(await files.exists(pluginsDir))) return []
  const entries = await files.list(pluginsDir)
  const names: string[] = []
  for (const entry of entries) {
    if (entry.kind !== 'dir') continue
    names.push(...(await skillNamesIn(files, join(pluginsDir, entry.name, 'skills'), entry.name)))
  }

  return names
}

/**
 * Discovers installed skills from the project's `.agents/skills/` and
 * global `~/.gemini/config/skills/` (plus plugin skills in both roots).
 */
export const discoverInstalledSkills = async (
  files: FileSystem,
  cwd: string,
  home: string = homedir(),
): Promise<string[]> => {
  const groups = await Promise.all([
    skillNamesIn(files, join(cwd, '.agents', 'skills')),
    pluginSkillNamesIn(files, join(cwd, '.agents', 'plugins')),
    skillNamesIn(files, join(home, '.gemini', 'config', 'skills')),
    pluginSkillNamesIn(files, join(home, '.gemini', 'config', 'plugins')),
  ])

  return [...new Set(groups.flat())].sort()
}
