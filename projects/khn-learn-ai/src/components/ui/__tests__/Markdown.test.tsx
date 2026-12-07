import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { Markdown } from '@/components/ui/Markdown';
import { AppThemeProvider } from '@/theme/ThemeProvider';
import { themes } from '@/theme/themes';
import { typeScale } from '@/theme/tokens';

async function renderMarkdown(source: string) {
  await render(
    <AppThemeProvider>
      <Markdown source={source} />
    </AppThemeProvider>,
  );
}

describe('Markdown', () => {
  it('renders headings with heading typography, emphasis included', async () => {
    await renderMarkdown('## Le théorème de **Pythagore**\n\nUn paragraphe.');
    const heading = screen.getByRole('header');
    expect(StyleSheet.flatten(heading.props.style).fontSize).toBe(typeScale.title3.fontSize);
    // The bold span only changes the weight: size and colour come from the heading.
    const bold = StyleSheet.flatten(screen.getByText('Pythagore').props.style);
    expect(bold.fontSize).toBeUndefined();
    expect(bold.color).toBeUndefined();
  });

  it('keeps the quote colour on its spans', async () => {
    await renderMarkdown('> Une *citation*');
    const italic = StyleSheet.flatten(screen.getByText('citation').props.style);
    expect(italic.color).toBeUndefined();
    expect(italic.fontStyle).toBe('italic');
    const quote = StyleSheet.flatten(screen.getByText('Une citation').props.style);
    expect(quote.color).toBe(themes.light.onPrimarySoft);
  });

  it('marks every heading level as a header for screen readers', async () => {
    await renderMarkdown('# Un\n\n## Deux\n\n### Trois');
    expect(screen.getAllByRole('header')).toHaveLength(3);
  });
});
