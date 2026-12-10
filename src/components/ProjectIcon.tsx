import React from 'react';
import Icon from 'react-native-vector-icons/Feather';
import { projectIconName } from '../utils/projectIcons';

type Props = {
  /** The project to draw; none draws the folder of a chat outside any project. */
  project: { id: string; icon?: string } | null | undefined;
  size: number;
  color: string;
};

/** A project's icon, where lists and headers used to show the first letter of its name. */
export const ProjectIcon: React.FC<Props> = ({ project, size, color }) => (
  <Icon name={projectIconName(project)} size={size} color={color} />
);
