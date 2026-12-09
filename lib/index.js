import { defineTool } from '@deepseek-ai/dsh-tools'
import {
  changelogText,
  checkDesignJson,
  checkDesignText,
  getPatternText,
  listPatternsJson,
  listPatternsText,
  meta,
  reviewPatternsJson,
  reviewPatternsText,
  searchPatternsText,
  whyText,
} from './core.js'
import { scanPathJson, scanPathText } from './scan.js'

export const name = 'dsh-sloppatterns'

export const inject = ['tools']

const output = (_args, value) => [{ type: 'text', text: value }]
const outputSchema = { schema: { type: 'string' }, render: output }

export function apply(ctx) {
  ctx.effect(() => {
    const disposers = [
      ctx.tools.register(defineTool({
        name: 'slop_check_design',
        description: 'Check CSS/HTML/JSX against the offline Slop Patterns rules; returns each matched AI design anti-pattern with its fix. format:json for machine output; strict:true adds a graded PASS/FAIL.',
        parameters: {
          code: {
            type: 'string',
            required: true,
            description: 'CSS, HTML or JSX to check. Full files are more accurate than snippets.',
          },
          format: {
            type: 'string',
            enum: ['text', 'json'],
            description: 'Output format; default text.',
          },
          strict: {
            type: 'boolean',
            description: 'Add a graded PASS/FAIL verdict for A3, A10, A15, A23, A36.',
          },
        },
        output: outputSchema,
        async execute(args, exec) {
          exec.signal.throwIfAborted()
          if (args.format === 'json') return checkDesignJson(args.code)
          return checkDesignText(args.code, { strict: args.strict })
        },
      })),
      ctx.tools.register(defineTool({
        name: 'slop_scan_path',
        description: 'Scan local HTML files/dirs for AI design anti-patterns. Recurses .html/.htm, inlines local stylesheets, skips node_modules and dot dirs. Offline. format:json for machine output; strict:true adds a graded PASS/FAIL; maxFiles default 200 (max 1000).',
        parameters: {
          path: {
            type: 'string',
            required: true,
            description: 'File or directory to scan. Absolute path recommended.',
          },
          format: {
            type: 'string',
            enum: ['text', 'json'],
            description: 'Output format; default text.',
          },
          strict: {
            type: 'boolean',
            description: 'Add a graded PASS/FAIL verdict for A3, A10, A15, A23, A36.',
          },
          maxFiles: {
            type: 'integer',
            description: 'Max HTML files in a directory scan; default 200, max 1000.',
          },
        },
        output: outputSchema,
        async execute(args, exec) {
          exec.signal.throwIfAborted()
          const options = { maxFiles: args.maxFiles, signal: exec.signal }
          if (args.format === 'json') return scanPathJson(args.path, options)
          return scanPathText(args.path, { ...options, strict: args.strict })
        },
      })),
      ctx.tools.register(defineTool({
        name: 'slop_list_patterns',
        description: 'List the full Slop Patterns taxonomy (code, id, name, one-liner). Optional track filter; format:json for machine output.',
        parameters: {
          track: {
            type: 'string',
            enum: ['surface', 'behavioral'],
            description: 'Filter by track.',
          },
          format: {
            type: 'string',
            enum: ['text', 'json'],
            description: 'Output format; default text.',
          },
        },
        output: outputSchema,
        async execute(args, exec) {
          exec.signal.throwIfAborted()
          return args.format === 'json' ? listPatternsJson(args.track) : listPatternsText(args.track)
        },
      })),
      ctx.tools.register(defineTool({
        name: 'slop_search_patterns',
        description: 'Plain-language search across all Slop Patterns; use when you know the symptom, not the code (e.g. "gradient headline" → A10).',
        parameters: {
          query: {
            type: 'string',
            required: true,
            description: 'Plain-language query.',
          },
        },
        output: outputSchema,
        async execute(args, exec) {
          exec.signal.throwIfAborted()
          return searchPatternsText(args.query)
        },
      })),
      ctx.tools.register(defineTool({
        name: 'slop_review_patterns',
        description: 'Keyword search limited to the 474 patterns no code check can flag (need a rendered page or human read). Returns a ranked list (code, id, name, one-liner) to follow up with slop_get_pattern for the fix and review steps. limit (default 6, max 20), track, format:json.',
        parameters: {
          query: {
            type: 'string',
            required: true,
            description: 'Keywords for the feature, screen or risk, e.g. "delete confirmation". Words of 3+ letters match pattern text.',
          },
          track: {
            type: 'string',
            enum: ['surface', 'behavioral'],
            description: 'surface = how a page looks; behavioral = what an agent or product does.',
          },
          limit: {
            type: 'integer',
            description: 'Max returned patterns; default 6, max 20.',
          },
          format: {
            type: 'string',
            enum: ['text', 'json'],
            description: 'Output format; default text.',
          },
        },
        output: outputSchema,
        async execute(args, exec) {
          exec.signal.throwIfAborted()
          const options = { track: args.track, limit: args.limit }
          if (args.format === 'json') return reviewPatternsJson(args.query, options)
          return reviewPatternsText(args.query, options)
        },
      })),
      ctx.tools.register(defineTool({
        name: 'slop_get_pattern',
        description: 'Get one Slop Patterns entry by id or code (e.g. a1): what it looks like, why it happens, who it hurts, the fix, sources, detection heuristic.',
        parameters: {
          id: {
            type: 'string',
            required: true,
            description: 'Pattern id or code.',
          },
        },
        output: outputSchema,
        async execute(args, exec) {
          exec.signal.throwIfAborted()
          return getPatternText(args.id)
        },
      })),
      ctx.tools.register(defineTool({
        name: 'slop_why',
        description: 'Return only why one Slop Patterns entry happens — which model, tool or template default produces it.',
        parameters: {
          id: {
            type: 'string',
            required: true,
            description: 'Pattern id or code.',
          },
        },
        output: outputSchema,
        async execute(args, exec) {
          exec.signal.throwIfAborted()
          return whyText(args.id)
        },
      })),
      ctx.tools.register(defineTool({
        name: 'slop_changelog',
        description: 'Slop Patterns library version, per-release changelog and versioning rules; use to cite a specific version.',
        parameters: {},
        output: outputSchema,
        async execute(_args, exec) {
          exec.signal.throwIfAborted()
          return changelogText()
        },
      })),
    ]
    console.log(`[dsh-sloppatterns] registered ${disposers.length} tools (Slop Patterns v${meta.version}; ${meta.graded} graded)`)

    return () => {
      for (const dispose of disposers.reverse()) {
        try {
          dispose()
        } catch {}
      }
    }
  }, 'dsh-sloppatterns: tools')
}