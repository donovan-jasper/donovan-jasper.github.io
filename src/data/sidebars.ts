import galleries from './galleries.json';

export const techSidebar = [{
  label: 'Tech',
  href: '/tech/',
  children: galleries.tech.items.map(({title,href}) => {
    const section = href === '/tech/cybersecurity/research/' ? galleries['tech/cybersecurity/research']
      : href === '/tech/cybersecurity/' ? galleries['tech/cybersecurity'] : null;
    return {label:title,href,children:section?.items.map(item=>({label:item.title,href:item.href})) ?? []};
  }),
}];

export const artsSidebar = [
  {
    label: 'Arts',
    href: '/arts/',
    children: [
      {
        label: 'Voice',
        href: '/arts/voice/',
        children: [
          { label: 'Coloratura', href: '/arts/voice/coloratura/' },
          { label: 'Autumn Leaves', href: '/arts/voice/autumn-leaves/' },
          { label: 'Coherence Without Closure', href: '/arts/voice/dichterliebe/' },
          { label: 'O del mio amato ben', href: '/arts/voice/o-del-mio-amato-ben/' },
          { label: 'Friends on the Other Side', href: '/arts/voice/friends-on-the-other-side/' },
          { label: 'The Roadside Fire', href: '/arts/voice/roadsidefire/' },
          { label: 'Der Wanderer', href: '/arts/voice/derwanderer/' },
          { label: 'Non Piu Andrai', href: '/arts/voice/figaro/' },
          { label: 'Stars', href: '/arts/voice/stars/' },
          { label: 'Flohlied', href: '/arts/voice/flohlied/' },
        ],
      },
      {
        label: 'Dance',
        href: '/arts/dance/',
        children: [
          { label: 'Gulnare Pas 2025', href: '/arts/dance/le-corsaire/' },
          { label: 'Rotary Waltz Finals', href: '/arts/dance/rotary-waltz/' },
          { label: 'Grand Pas de Deux 2024', href: '/arts/dance/gp2024/' },
          { label: 'Grand Pas de Deux 2023', href: '/arts/dance/gp2023/' },
          { label: 'Cross Step Waltz', href: '/arts/dance/waltzcomp/' },
          { label: 'Opening Performances', href: '/arts/dance/openingperformances/' },
          { label: 'Are You Going?', href: '/arts/dance/california-dance-classics/' },
        ],
      },
    ],
  },
];
