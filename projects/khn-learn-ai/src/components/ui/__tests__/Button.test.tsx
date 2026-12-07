import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { Button } from '@/components/ui/Button';
import { AppThemeProvider } from '@/theme/ThemeProvider';

async function renderButton(props: { disabled?: boolean; onPress?: () => void }) {
  await render(
    <AppThemeProvider>
      <Button label="Résumer" onPress={props.onPress ?? (() => undefined)} disabled={props.disabled} />
    </AppThemeProvider>,
  );
  return screen.getByRole('button', { name: 'Résumer' });
}

describe('Button', () => {
  it('looks dimmed and ignores presses when disabled', async () => {
    const onPress = jest.fn();
    const button = await renderButton({ disabled: true, onPress });
    expect(StyleSheet.flatten(button.props.style).opacity).toBe(0.5);
    expect(button.props.accessibilityState).toEqual(expect.objectContaining({ disabled: true }));
    await fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('is fully opaque when enabled', async () => {
    const button = await renderButton({});
    expect(StyleSheet.flatten(button.props.style).opacity).toBe(1);
  });
});
