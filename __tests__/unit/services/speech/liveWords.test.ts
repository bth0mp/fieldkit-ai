import { liveWords, splitLiveWords } from '../../../../src/services/speech/liveWords';

describe('splitLiveWords', () => {
  it('settles the words that did not change and guesses the new tail', () => {
    expect(splitLiveWords('find the', 'find the water')).toEqual({ settled: 'find the', guess: 'water' });
  });

  it('treats the first text as all guess', () => {
    expect(splitLiveWords('', 'find')).toEqual({ settled: '', guess: 'find' });
  });

  it('settles nothing when the first word was rewritten', () => {
    expect(splitLiveWords('find the water', 'fine the water filter')).toEqual({
      settled: '',
      guess: 'fine the water filter',
    });
  });

  it('settles everything when the text did not change', () => {
    expect(splitLiveWords('a b', 'a b')).toEqual({ settled: 'a b', guess: '' });
  });

  it('ignores extra whitespace', () => {
    expect(splitLiveWords(' a  b ', 'a b\n c')).toEqual({ settled: 'a b', guess: 'c' });
  });
});

describe('liveWords tracker', () => {
  afterEach(() => liveWords.reset());

  it('settles against the text before and forgets it on reset', () => {
    liveWords.note('find the');
    liveWords.note('find the water');
    expect(liveWords.get()).toEqual({ settled: 'find the', guess: 'water' });
    liveWords.reset();
    expect(liveWords.get()).toEqual({ settled: '', guess: '' });
    liveWords.note('find the water');
    expect(liveWords.get()).toEqual({ settled: '', guess: 'find the water' });
  });

  it('keeps the words on screen when the newest text is empty', () => {
    liveWords.note('find');
    liveWords.note('');
    expect(liveWords.get()).toEqual({ settled: '', guess: 'find' });
  });
});
