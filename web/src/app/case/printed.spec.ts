import { cutAtNames } from './printed';

describe('a printed line', () => {
  it('shows a hidden name as a bar and leaves the rest as it was', () => {
    expect(cutAtNames('search for [name 1]: no answer')).toEqual([
      { text: 'search for ', isHidden: false },
      { text: 'name 1', isHidden: true },
      { text: ': no answer', isHidden: false },
    ]);
  });

  it('does not take other brackets for names', () => {
    expect(cutAtNames('pool [12 of 12] is empty')).toEqual([
      { text: 'pool [12 of 12] is empty', isHidden: false },
    ]);
  });
});
