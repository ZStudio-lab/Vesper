(() => {
  const PROVIDERS = {
    anthropic: {
      tag: 'Direct Connection',
      title: 'Claude Opus, Sonnet & Haiku',
      desc: 'Stream directly from Anthropic with extended thinking controls, vision attachments, and clean model naming.',
      models: [
        ['Opus', 'Deep reasoning & complex synthesis'],
        ['Sonnet', 'Everyday writing & engineering'],
        ['Haiku', 'Instant low-latency responses'],
      ],
    },
    openai: {
      tag: 'Direct Connection',
      title: 'GPT & Reasoning Models',
      desc: 'Connect your OpenAI key for multimodal chat, fast structured outputs, and voice dictation.',
      models: [
        ['GPT-4o / GPT-4.1', 'Everyday intelligence & tool speed'],
        ['o3 / o4-mini', 'Focused reasoning & verification'],
        ['Voice Dictation', 'Hands-free speech transcription'],
      ],
    },
    gemini: {
      tag: 'Direct Connection',
      title: 'Gemini Pro & Flash',
      desc: 'Work across long documents, PDFs, and visual references directly through your Gemini API key.',
      models: [
        ['Gemini Pro', 'Deep long-context analysis'],
        ['Gemini Flash', 'Responsive everyday work'],
        ['Flash-Lite', 'Rapid lightweight summaries'],
      ],
    },
    ollama: {
      tag: '100% On-Device',
      title: 'Local Models via Ollama',
      desc: 'Keep every word completely offline on your own hardware with zero API billing or external requests.',
      models: [
        ['Local Coding Models', 'Private repository assistance'],
        ['Offline Reasoning', 'Zero external network traffic'],
        ['Instant Switching', 'Auto-detected installed models'],
      ],
    },
    openrouter: {
      tag: 'Multi-Model Key',
      title: 'OpenRouter Catalog',
      desc: 'Use a single key to switch smoothly across dozens of leading frontier and open-weight models.',
      models: [
        ['Frontier Models', 'Unified billing & instant switching'],
        ['Open Weights', 'Fast experimentation side by side'],
      ],
    },
    groq: {
      tag: 'High-Speed Inference',
      title: 'Groq Instant Streaming',
      desc: 'Sub-second responses elevated by Vesper Cowork planning helpers for accurate technical output.',
      models: [
        ['Llama 3.3 70B', 'Instant conversational speed'],
        ['Reasoning Tiers', 'Structured problem solving'],
      ],
    },
    deepseek: {
      tag: 'Direct Connection',
      title: 'DeepSeek Chat & Reasoner',
      desc: 'Clear collapsible thought traces paired with Vesper workspace tools and clean citation formatting.',
      models: [
        ['DeepSeek Reasoner', 'Transparent thought steps'],
        ['DeepSeek Chat', 'Fast general assistance'],
      ],
    },
    nvidia: {
      tag: 'NVIDIA NIM',
      title: 'Nemotron, Llama & Qwen on NIM',
      desc: 'Connect your NVIDIA NIM API key for ultra-fast hosted open-weights, multimodal vision, and reasoning models.',
      models: [
        ['Nemotron 3 Nano Omni', 'Multimodal vision & reasoning'],
        ['Llama 3.3 / Qwen 3', 'High-throughput coding & chat'],
      ],
    },
  };

  // Appearance toggle
  document.getElementById('themeToggle')?.addEventListener('click', () => {
    document.documentElement.classList.toggle('dark');
  });

  // Hero workspace tabs
  const tabs = document.querySelectorAll('[data-scene]');
  const panels = document.querySelectorAll('[data-scene-panel]');
  tabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const target = tab.getAttribute('data-scene');
      tabs.forEach((t) => {
        const active = t === tab;
        t.classList.toggle('active', active);
        t.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      panels.forEach((p) => {
        p.classList.toggle('active', p.getAttribute('data-scene-panel') === target);
      });
    });
  });

  // Quick Entry interactive capsule
  const quickForm = document.getElementById('demoQuickEntryForm');
  const quickInput = document.getElementById('demoQuickInput');
  const quickResult = document.getElementById('demoQuickResult');
  quickForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    const val = (quickInput?.value || '').trim();
    if (!val || !quickResult) return;
    quickResult.textContent = `Opening Vesper with: "${val}"`;
    if (quickInput) quickInput.value = '';
  });

  // Artifacts Preview / Markdown toggle
  const previewView = document.getElementById('artPreviewView');
  const sourceView = document.getElementById('artSourceView');
  const artButtons = document.querySelectorAll('[data-art-tab]');
  artButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.getAttribute('data-art-tab');
      artButtons.forEach((b) => b.classList.toggle('active', b === btn));
      if (previewView && sourceView) {
        previewView.hidden = mode !== 'preview';
        sourceView.hidden = mode !== 'source';
      }
    });
  });

  // BYOK provider switcher
  const pvTag = document.getElementById('pvTag');
  const pvTitle = document.getElementById('pvTitle');
  const pvDesc = document.getElementById('pvDesc');
  const pvModels = document.getElementById('pvModels');
  const providerButtons = document.querySelectorAll('[data-provider]');

  providerButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-provider');
      const data = id ? PROVIDERS[id] : null;
      if (!data) return;

      providerButtons.forEach((b) => b.classList.toggle('active', b === btn));
      if (pvTag) pvTag.textContent = data.tag;
      if (pvTitle) pvTitle.textContent = data.title;
      if (pvDesc) pvDesc.textContent = data.desc;
      if (pvModels) {
        pvModels.innerHTML = '';
        data.models.forEach(([name, note]) => {
          const row = document.createElement('div');
          row.className = 'prov-row';
          const strong = document.createElement('strong');
          strong.textContent = name;
          const span = document.createElement('span');
          span.textContent = note;
          row.append(strong, span);
          pvModels.appendChild(row);
        });
      }
    });
  });

  // Copy-to-clipboard buttons (Vesper Code CLI install command)
  const copyText = async (text) => {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    document.execCommand('copy');
    area.remove();
  };

  document.querySelectorAll('[data-copy-target]').forEach((button) => {
    button.addEventListener('click', async () => {
      const target = document.getElementById(button.getAttribute('data-copy-target') || '');
      if (!target) return;
      const text = (target.textContent || '').trim();
      if (!text) return;
      const original = button.textContent;
      try {
        await copyText(text);
        button.textContent = 'Copied!';
        button.classList.add('copied');
        setTimeout(() => {
          button.textContent = original;
          button.classList.remove('copied');
        }, 1800);
      } catch {
        button.textContent = 'Copy failed';
        setTimeout(() => {
          button.textContent = original;
        }, 1800);
      }
    });
  });

  // Mobile navigation menu
  const mobileMenu = document.querySelector('.rail-menu');
  if (mobileMenu) {
    mobileMenu.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => mobileMenu.removeAttribute('open'));
    });
    document.addEventListener('click', (event) => {
      if (mobileMenu.open && !mobileMenu.contains(event.target)) {
        mobileMenu.removeAttribute('open');
      }
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && mobileMenu.open) {
        mobileMenu.removeAttribute('open');
      }
    });
  }

  // Highlight the section currently in view
  const railLinks = Array.from(
    document.querySelectorAll('.rail-nav a[href^="#"], .rail-menu-panel a[href^="#"]')
  );
  const tracked = [];
  railLinks.forEach((link) => {
    const id = link.getAttribute('href');
    const section = id ? document.querySelector(id) : null;
    if (section && !tracked.some((item) => item.section === section)) {
      tracked.push({ section, links: [] });
    }
    const entry = tracked.find((item) => item.section === section);
    if (entry) entry.links.push(link);
  });

  if (tracked.length) {
    let frame = 0;
    const updateActive = () => {
      frame = 0;
      let current = tracked[0];
      for (const item of tracked) {
        if (item.section.getBoundingClientRect().top <= 150) current = item;
      }
      tracked.forEach((item) => {
        item.links.forEach((link) => {
          const active = item === current;
          link.classList.toggle('active', active);
          if (active) link.setAttribute('aria-current', 'true');
          else link.removeAttribute('aria-current');
        });
      });
    };
    const requestUpdate = () => {
      if (!frame) frame = requestAnimationFrame(updateActive);
    };
    window.addEventListener('scroll', requestUpdate, { passive: true });
    window.addEventListener('resize', requestUpdate);
    updateActive();
  }
})();
