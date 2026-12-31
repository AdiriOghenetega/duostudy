import { render, screen } from '@testing-library/react-native';

import { ThemedText } from '@/components/themed-text';

describe('smoke test', () => {
  it('renders a themed text element with jest-expo and React Native Testing Library', async () => {
    await render(<ThemedText>DuoStudy</ThemedText>);

    expect(screen.getByText('DuoStudy')).toBeTruthy();
  });
});
