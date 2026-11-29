import React from 'react';
import { Text } from 'react-native';
import { useTheme } from '../../../theme';
import { TYPOGRAPHY, SPACING } from '../../../constants';
import type { Message } from '../../../types';

interface MessageSourcesProps {
  message: Pick<Message, 'sources' | 'noSourceMatch'>;
  /** Called with the cited document's id when its name is tapped. */
  onOpenSource?: (docId: number) => void;
}

type Source = NonNullable<Message['sources']>[number];

/** A guide's file name without its .pdf, as Home's search shows it. */
const shownName = (name: string) => name.replace(/\.pdf$/i, '');

const pagesLabel = (pages: number[]) => (pages.length > 0 ? `, p. ${pages.join(', ')}` : '');

/** The line under a reply that names where it came from, or says the knowledge base had nothing. */
export function MessageSources({ message, onOpenSource }: Readonly<MessageSourcesProps>) {
  const { colors } = useTheme();
  const style = { ...TYPOGRAPHY.label, color: colors.textSecondary, marginTop: SPACING.xs };
  const { sources, noSourceMatch } = message;

  if (sources && sources.length > 0) {
    return (
      <Text testID="message-sources" style={style}>
        {'From: '}
        {sources.map((s: Source, i: number) => (
          <React.Fragment key={s.docId}>
            {i > 0 && ' · '}
            <Text
              accessibilityRole="link"
              accessibilityLabel={`Open ${shownName(s.name)}`}
              onPress={() => onOpenSource?.(s.docId)}
            >
              {shownName(s.name)}
            </Text>
            {pagesLabel(s.pages)}
          </React.Fragment>
        ))}
      </Text>
    );
  }
  if (noSourceMatch) {
    return <Text testID="message-no-source" style={style}>{`Nothing in your ${noSourceMatch} matched this question.`}</Text>;
  }
  return null;
}
