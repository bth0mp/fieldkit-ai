import { parseToolArguments, missingRequired, toolCallKey, reviewToolCall, newToolCallLedger } from '../../../../src/services/tools/toolArguments';

describe('parseToolArguments', () => {
  it('reads a JSON object string', () => {
    expect(parseToolArguments('{"query":"water"}')).toEqual({ ok: true, args: { query: 'water' } });
  });

  it('says what is wrong with text that is not JSON', () => {
    expect(parseToolArguments('{bad')).toEqual({ ok: false, problem: 'not valid JSON' });
  });

  it('passes an object through', () => {
    expect(parseToolArguments({ query: 'water' })).toEqual({ ok: true, args: { query: 'water' } });
  });

  it('reads no arguments at all as an empty object', () => {
    expect(parseToolArguments('')).toEqual({ ok: true, args: {} });
    expect(parseToolArguments(undefined)).toEqual({ ok: true, args: {} });
  });

  it('reads a JSON null as no arguments, as a tool with no parameters is called', () => {
    expect(parseToolArguments('null')).toEqual({ ok: true, args: {} });
    expect(parseToolArguments(' null ')).toEqual({ ok: true, args: {} });
  });

  it('still reads curly quotes and unquoted keys that small models emit', () => {
    expect(parseToolArguments('{\u201Cexpression\u201D:\u201C7 * 7\u201D}')).toEqual({ ok: true, args: { expression: '7 * 7' } });
    expect(parseToolArguments('{expression: "2+2"}')).toEqual({ ok: true, args: { expression: '2+2' } });
  });

  it('refuses JSON that is not an object', () => {
    expect(parseToolArguments('[1,2]').ok).toBe(false);
    expect(parseToolArguments('5').ok).toBe(false);
  });
});

describe('missingRequired', () => {
  it('names the first required parameter that is missing', () => {
    expect(missingRequired('convert_units', {})).toBe('value');
    expect(missingRequired('convert_units', { value: 3 })).toBe('from');
  });

  it('treats a blank string as missing and zero as present', () => {
    expect(missingRequired('convert_units', { value: 0, from: ' ', to: 'km' })).toBe('from');
    expect(missingRequired('convert_units', { value: 0, from: 'mi', to: 'km' })).toBeNull();
  });

  it('has nothing to say about a tool it does not know', () => {
    expect(missingRequired('no_such_tool', {})).toBeNull();
  });
});

describe('toolCallKey', () => {
  it('is the same whatever order the keys come in, at every level', () => {
    expect(toolCallKey('a', { b: 1, a: { d: 1, c: 2 } })).toBe(toolCallKey('a', { a: { c: 2, d: 1 }, b: 1 }));
  });

  it('differs when the name or a value differs', () => {
    expect(toolCallKey('a', { b: 1 })).not.toBe(toolCallKey('c', { b: 1 }));
    expect(toolCallKey('a', { b: 1 })).not.toBe(toolCallKey('a', { b: 2 }));
  });
});

describe('reviewToolCall', () => {
  it('names every required parameter the call leaves out', () => {
    const review = reviewToolCall(newToolCallLedger(), { name: 'draft_email', arguments: {} });
    expect(review?.note).toBe('Arguments for draft_email are missing required parameters: subject, body. Call draft_email again with them.');
    expect(review?.answerNow).toBe(false);
  });

  it('names a single missing parameter and ends tool use on the second bad call', () => {
    const ledger = newToolCallLedger();
    const call = { name: 'draft_email', arguments: { subject: 'Hi', body: ' ' } };
    expect(reviewToolCall(ledger, call)?.note).toBe('Arguments for draft_email are missing required parameter: body. Call draft_email again with it.');
    expect(reviewToolCall(ledger, call)?.answerNow).toBe(true);
  });
});
