import Svg, { Circle, Path } from 'react-native-svg';

export function Landscape() {
  return (
    <Svg width={112} height={88} viewBox="0 0 125 94" accessible={false}>
      <Circle cx={81} cy={32} r={21} fill="#F1BB57" />
      <Path d="M6 77Q36 21 88 72L114 83H6Z" fill="#AACDB0" />
      <Path d="M32 83Q74 42 119 56V83Z" fill="#418468" />
      <Path d="M65 83Q77 69 99 62Q84 72 81 83" fill="#F7ECC7" />
      <Path d="M25 83V33M25 58Q2 56 9 38Q24 41 25 58M25 50Q27 28 43 27Q47 42 25 50M25 35Q11 23 23 12Q35 19 25 35" fill="#226149" stroke="#226149" strokeWidth={2} />
      <Path d="M49 19l5 3 5-4M99 10l5 3 5-4" fill="none" stroke="#638875" strokeWidth={2} />
    </Svg>
  );
}
