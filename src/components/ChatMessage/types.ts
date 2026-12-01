import { Message } from '../../types';
import type { ToolLink } from '../../services/tools/toolLinks';

export interface ChatMessageProps {
  message: Message;
  isStreaming?: boolean;
  onImagePress?: (uri: string) => void;
  onCopy?: (content: string) => void;
  onRetry?: (message: Message) => void;
  /** Return false when the edit is refused: the editor then stays open with the typed text. */
  onEdit?: (message: Message, newContent: string) => boolean | void;
  onGenerateImage?: (prompt: string) => void;
  showActions?: boolean;
  canGenerateImage?: boolean;
  canSpeak?: boolean;
  onSpeak?: () => void;
  showGenerationDetails?: boolean;
  animateEntry?: boolean;
  /** Extra element rendered at the end of the meta row (e.g. TTSButton) */
  metaExtra?: React.ReactNode;
  /** Called with a cited document's id when its name under the reply is tapped. */
  onOpenSource?: (docId: number) => void;
  /** Called when the chip under a quick_reference or open_guide result is tapped. */
  onOpenToolLink?: (link: ToolLink) => void;
}

// ParsedContent is owned by the util that produces it (utils/messageContent). Re-exported here
// so existing component imports (`./types`) keep working without utils depending on this module.
export type { ParsedContent } from '../../utils/messageContent';
