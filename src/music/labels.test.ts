import { describe, expect, it } from 'vitest'
import { MAX_LABEL_LENGTH, tidyLabel } from '@/music/labels'

describe('tidyLabel', () => {
  it('keeps a plain label as it is', () => {
    expect(tidyLabel('1')).toBe('1')
    expect(tidyLabel('mf')).toBe('mf')
    expect(tidyLabel('twin-')).toBe('twin-')
  })

  it('trims the ends and folds the whitespace inside into single spaces', () => {
    expect(tidyLabel('  slow  down ')).toBe('slow down')
    expect(tidyLabel('a\tb\nc')).toBe('a b c')
  })

  it('takes control characters out', () => {
    expect(tidyLabel('a\u0000b')).toBe('a b')
    expect(tidyLabel('\u0007')).toBeUndefined()
  })

  it('is undefined for nothing, or only spaces', () => {
    expect(tidyLabel('')).toBeUndefined()
    expect(tidyLabel('   ')).toBeUndefined()
  })

  it('cuts a long label to the limit, without leaving a space at the end', () => {
    const cut = tidyLabel('x'.repeat(MAX_LABEL_LENGTH + 5))
    expect(cut).toBe('x'.repeat(MAX_LABEL_LENGTH))
    expect(tidyLabel(`${'x'.repeat(MAX_LABEL_LENGTH - 1)} yyy`)).toBe('x'.repeat(MAX_LABEL_LENGTH - 1))
  })
})
