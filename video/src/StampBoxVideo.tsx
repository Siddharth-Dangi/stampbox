import React from 'react';
import { TransitionSeries, linearTiming } from '@remotion/transitions';
import { fade } from '@remotion/transitions/fade';
import { slide } from '@remotion/transitions/slide';
import { Scene1Hook } from './scenes/Scene1Hook';
import { Scene2Reveal } from './scenes/Scene2Reveal';
import { Scene3LoopDeny } from './scenes/Scene3LoopDeny';
import { Scene4ApproveEdit } from './scenes/Scene4ApproveEdit';
import { Scene5Integrations } from './scenes/Scene5Integrations';
import { Scene6CTA } from './scenes/Scene6CTA';

export const STAMPBOX_VIDEO_FPS = 30;
export const TRANSITION_FRAMES = 12;

export const STAMPBOX_TOTAL_FRAMES =
  120 + 105 + 165 + 135 + 120 + 105 - 5 * TRANSITION_FRAMES; // 690f = 23.0s

export const StampBoxLaunchVideo: React.FC = () => {
  return (
    <TransitionSeries>
      <TransitionSeries.Sequence durationInFrames={120}>
        <Scene1Hook />
      </TransitionSeries.Sequence>
      <TransitionSeries.Transition
        presentation={fade()}
        timing={linearTiming({ durationInFrames: TRANSITION_FRAMES })}
      />
      <TransitionSeries.Sequence durationInFrames={105}>
        <Scene2Reveal />
      </TransitionSeries.Sequence>
      <TransitionSeries.Transition
        presentation={slide({ direction: 'from-right' })}
        timing={linearTiming({ durationInFrames: TRANSITION_FRAMES })}
      />
      <TransitionSeries.Sequence durationInFrames={165}>
        <Scene3LoopDeny />
      </TransitionSeries.Sequence>
      <TransitionSeries.Transition
        presentation={slide({ direction: 'from-bottom' })}
        timing={linearTiming({ durationInFrames: TRANSITION_FRAMES })}
      />
      <TransitionSeries.Sequence durationInFrames={135}>
        <Scene4ApproveEdit />
      </TransitionSeries.Sequence>
      <TransitionSeries.Transition
        presentation={fade()}
        timing={linearTiming({ durationInFrames: TRANSITION_FRAMES })}
      />
      <TransitionSeries.Sequence durationInFrames={120}>
        <Scene5Integrations />
      </TransitionSeries.Sequence>
      <TransitionSeries.Transition
        presentation={fade()}
        timing={linearTiming({ durationInFrames: TRANSITION_FRAMES })}
      />
      <TransitionSeries.Sequence durationInFrames={105}>
        <Scene6CTA />
      </TransitionSeries.Sequence>
    </TransitionSeries>
  );
};
