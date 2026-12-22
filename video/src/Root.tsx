import React from 'react';
import { Composition } from 'remotion';
import {
  STAMPBOX_TOTAL_FRAMES,
  STAMPBOX_VIDEO_FPS,
  StampBoxLaunchVideo,
} from './StampBoxVideo';

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="StampBoxLaunch"
        component={StampBoxLaunchVideo}
        durationInFrames={STAMPBOX_TOTAL_FRAMES}
        fps={STAMPBOX_VIDEO_FPS}
        width={1920}
        height={1080}
      />
    </>
  );
};
