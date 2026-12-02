(() => {
  'use strict';
  const $ = (selector, scope = document) => scope.querySelector(selector);
  const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];
  const icon = (name) => `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><use href="#icon-${name}"/></svg>`;

  const menuButton = $('.menu-button');
  const navigation = $('#main-nav');
  function closeMenu(restoreFocus = false) {
    navigation.classList.remove('open');
    menuButton.setAttribute('aria-expanded', 'false');
    menuButton.querySelector('span').textContent = 'Menu';
    if (restoreFocus) menuButton.focus();
  }
  menuButton.addEventListener('click', () => {
    const opening = menuButton.getAttribute('aria-expanded') !== 'true';
    menuButton.setAttribute('aria-expanded', String(opening));
    navigation.classList.toggle('open', opening);
    menuButton.querySelector('span').textContent = opening ? 'Close' : 'Menu';
  });
  navigation.addEventListener('click', event => {
    if (event.target.closest('a')) closeMenu();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && menuButton.getAttribute('aria-expanded') === 'true') closeMenu(true);
  });
  document.addEventListener('click', event => {
    if (!event.target.closest('.site-header')) closeMenu();
  });
  matchMedia('(min-width:901px)').addEventListener('change', event => {
    if (event.matches) closeMenu();
  });

  const tabs = $$('.program-tab');
  function selectTab(tab) {
    tabs.forEach(item => {
      const selected = item === tab;
      item.setAttribute('aria-selected', String(selected));
      item.tabIndex = selected ? 0 : -1;
      document.getElementById(item.getAttribute('aria-controls')).hidden = !selected;
    });
  }
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => selectTab(tab));
    tab.addEventListener('keydown', event => {
      let next = index;
      if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
      else if (event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length;
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = tabs.length - 1;
      else return;
      event.preventDefault();
      selectTab(tabs[next]);
      tabs[next].focus();
    });
  });

  const dialog = $('#media-dialog');
  const dialogContent = $('#dialog-content');
  const dialogTitle = $('#dialog-title');
  let lastFocus;
  let dialogKind = '';
  let photoToken = 0;
  function openDialog(title, content, kind = '') {
    lastFocus = document.activeElement;
    dialogTitle.textContent = title;
    dialogContent.innerHTML = content;
    dialogKind = kind;
    dialog.classList.toggle('lightbox', kind === 'photo');
    dialog.showModal();
    $('.close-dialog', dialog).focus();
  }
  $('.close-dialog', dialog).addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
  });
  dialog.addEventListener('close', () => {
    photoToken++;
    dialogContent.innerHTML = '';
    dialogKind = '';
    if (lastFocus?.isConnected) lastFocus.focus();
  });
  $$('[data-info="preview"]').forEach(link => link.addEventListener('click', event => {
    event.preventDefault();
    openDialog('About this private preview', '<p>This is the proposed new Exodus Recovery website. The main exodusrecovery.org website has not been replaced.</p><p>The phone links dial the numbers supplied by Exodus. Donation links open the existing live Stripe checkout or the current monthly giving page.</p><p>The contact form sends inquiries through FormSubmit to the Exodus Zoho mailbox. The mailbox owner activated this preview and confirmed a received inquiry on December 2, 2026. Delivery from the main domain will be checked after the new website is deployed there.</p><a class="button outline" href="/privacy/">Read the privacy notice</a>');
  }));
  $$('[data-call-options]').forEach(link => link.addEventListener('click', event => {
    event.preventDefault();
    openDialog('Choose your language', '<p>Call the team member who can help in your preferred language.</p><div class="call-options"><a href="tel:+15719822395"><strong>English</strong><span>(571) 982-2395</span></a><a href="tel:+14455008065"><strong lang="ru">Русский</strong><span>(445) 500-8065</span></a><a href="tel:+14455008065"><strong lang="uk">Українська</strong><span>(445) 500-8065</span></a></div>', 'calls');
  }));
  $$('[data-video]').forEach(button => button.addEventListener('click', () => {
    if (button.dataset.video === 'feliks') {
      openDialog('Feliks Galkin’s testimony', '<video class="video-frame" controls playsinline preload="metadata" poster="/assets/feliks.webp"><source src="/assets/feliks-testimony.mp4" type="video/mp4">Your browser does not support embedded video.</video><p class="video-external"><a href="/assets/feliks-testimony.mp4" target="_blank" rel="noopener noreferrer">Open the video separately</a></p>', 'video');
    } else {
      openDialog('Meet Exodus Recovery', '<iframe class="video-frame" src="https://www.youtube-nocookie.com/embed/rf4kmI2G7RU?rel=0" title="Exodus Recovery introduction" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe><p class="video-external">If the player is unavailable, <a href="https://www.youtube.com/watch?v=rf4kmI2G7RU" target="_blank" rel="noopener noreferrer">watch the video on YouTube</a>.</p>', 'video');
    }
  }));

  let gallery = [];
  let activePhotos = [];
  let currentPhoto = 0;
  const galleryReady = fetch('/gallery-data.json').then(response => {
    if (!response.ok) throw new Error('Gallery unavailable');
    return response.json();
  }).then(data => { gallery = data; }).catch(() => { gallery = []; });
  const filters = $$('.gallery-filter');
  filters.forEach(button => button.addEventListener('click', () => {
    filters.forEach(other => other.setAttribute('aria-pressed', String(other === button)));
    const selected = button.dataset.filter;
    $$('.gallery-item').forEach(item => item.hidden = selected !== 'All photos' && item.dataset.category !== selected);
    const count = $$('.gallery-item:not([hidden])').length;
    $('.gallery-count').textContent = `${count} ${count === 1 ? 'photograph' : 'photographs'}`;
  }));
  async function showPhoto(index) {
    currentPhoto = (index + activePhotos.length) % activePhotos.length;
    const entry = activePhotos[currentPhoto];
    const token = ++photoToken;
    const image = $('#lightbox-image');
    const caption = $('#lightbox-caption');
    if (!entry || !image) return;
    image.setAttribute('aria-busy', 'true');
    caption.textContent = `Loading photo ${currentPhoto + 1} of ${activePhotos.length}…`;
    const next = new Image();
    next.src = `/assets/gallery-${String(entry.n).padStart(2, '0')}.webp`;
    try {
      await next.decode();
      if (token !== photoToken || !dialog.open) return;
      image.src = next.src;
      image.alt = entry.alt;
      caption.textContent = `${entry.caption} · ${currentPhoto + 1} of ${activePhotos.length}`;
      image.removeAttribute('aria-busy');
      const adjacent = activePhotos[(currentPhoto + 1) % activePhotos.length];
      const preload = new Image();
      preload.src = `/assets/gallery-${String(adjacent.n).padStart(2, '0')}.webp`;
    } catch {
      if (token === photoToken) {
        caption.textContent = 'This image could not load. Try the next photograph.';
        image.removeAttribute('aria-busy');
      }
    }
  }
  $$('[data-photo]').forEach(button => button.addEventListener('click', async () => {
    await galleryReady;
    if (!gallery.length) {
      openDialog('Gallery', '<p>The gallery could not load. Please refresh the page and try again.</p>');
      return;
    }
    const pagePhotos = $$('.gallery-item:not([hidden]) [data-photo]');
    activePhotos = pagePhotos.length ? pagePhotos.map(item => gallery.find(p => p.n === Number(item.dataset.photo))).filter(Boolean) : gallery;
    const start = activePhotos.findIndex(entry => entry.n === Number(button.dataset.photo));
    openDialog('Life at Exodus', `<img id="lightbox-image" class="lightbox-image" alt=""><div class="lightbox-caption"><p id="lightbox-caption" role="status" aria-live="polite"></p><div class="lightbox-controls"><button type="button" data-photo-nav="-1" aria-label="Previous photo">${icon('prev')}</button><button type="button" data-photo-nav="1" aria-label="Next photo">${icon('chevron')}</button></div></div>`, 'photo');
    $$('[data-photo-nav]', dialog).forEach(control => control.addEventListener('click', () => showPhoto(currentPhoto + Number(control.dataset.photoNav))));
    showPhoto(Math.max(0, start));
  }));
  dialog.addEventListener('keydown', event => {
    if (dialogKind !== 'photo') return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      showPhoto(currentPhoto + (event.key === 'ArrowLeft' ? -1 : 1));
    }
  });
  let touchX = null;
  dialog.addEventListener('touchstart', event => {
    if (dialogKind === 'photo' && event.touches.length === 1 && event.target.closest('.lightbox-image')) touchX = event.touches[0].clientX;
  }, { passive: true });
  dialog.addEventListener('touchend', event => {
    if (dialogKind !== 'photo' || touchX === null) return;
    const delta = event.changedTouches[0].clientX - touchX;
    if (Math.abs(delta) > 55) showPhoto(currentPhoto + (delta < 0 ? 1 : -1));
    touchX = null;
  }, { passive: true });

  const form = $('#contact-form');
  if (form) {
    $$('[data-for]').forEach(link => link.addEventListener('click', () => {
      $('#contact-for').value = link.dataset.for;
    }));
    $$('[data-interest]').forEach(link => link.addEventListener('click', () => {
      const message = $('#contact-message');
      if (!message.value) message.value = `I would like to learn more about ${link.dataset.interest.toLowerCase()}.`;
    }));
    function preferredContact() {
      const preferPhone = $('[name="preferred-contact"]:checked', form).value === 'phone';
      $('#contact-phone').required = preferPhone;
      $('#contact-phone').setCustomValidity('');
      $('#contact-email').required = !preferPhone;
      $('#phone-optional').textContent = preferPhone ? '' : '(optional)';
      $('#email-optional').textContent = preferPhone ? '(optional)' : '';
    }
    $$('[name="preferred-contact"]').forEach(input => input.addEventListener('change', preferredContact));
    let sending = false;
    form.addEventListener('submit', event => {
      const name = $('#contact-name');
      const phone = $('#contact-phone');
      name.value = name.value.trim();
      phone.value = phone.value.trim();
      $('#contact-email').value = $('#contact-email').value.trim();
      name.setCustomValidity(name.value ? '' : 'Please enter your name.');
      phone.setCustomValidity(phone.required && !phone.value ? 'Please enter a phone number so we can call you.' : '');
      if (sending || !form.reportValidity()) {
        event.preventDefault();
        return;
      }
      sending = true;
      const button = $('button[type="submit"]', form);
      button.disabled = true;
      button.textContent = 'Opening verification…';
      $('.form-status', form).textContent = 'Continue on FormSubmit to finish the verification step.';
      // Allow the native HTTPS POST. A success message here would not prove delivery.
    });
    form.addEventListener('input', () => {
      $('#contact-name').setCustomValidity('');
      $('#contact-phone').setCustomValidity('');
      $('.form-status', form).textContent = '';
    });
    window.addEventListener('pageshow', () => {
      sending = false;
      const button = $('button[type="submit"]', form);
      button.disabled = false;
      button.textContent = 'Continue to send message';
      $('.form-status', form).textContent = '';
    });
    preferredContact();
  }

})();
