(function () {
  'use strict';

  var root = document.documentElement;
  var themeButton = document.querySelector('.theme-toggle');

  function applyTheme(mode) {
    var isDark = mode === 'dark';
    root.classList.toggle('dark', isDark);
    var themeColor = document.querySelector('meta[name="theme-color"]');
    if (themeColor) {
      themeColor.content = isDark ? '#111112' : '#f6f6f3';
    }

    try {
      localStorage.setItem('portfolio-theme', isDark ? 'dark' : 'light');
    } catch (error) {
      // The theme still works when browser storage is unavailable.
    }

    if (themeButton) {
      themeButton.setAttribute('aria-pressed', String(isDark));
    }
  }

  if (themeButton) {
    themeButton.addEventListener('click', function () {
      applyTheme(root.classList.contains('dark') ? 'light' : 'dark');
    });
    themeButton.setAttribute('aria-pressed', String(root.classList.contains('dark')));
  }

  var header = document.querySelector('.site-header');

  function syncHeader() {
    if (header) {
      header.classList.toggle('scrolled', window.scrollY > 10);
    }
  }

  syncHeader();
  window.addEventListener('scroll', syncHeader, { passive: true });

  var menuButton = document.querySelector('.menu-toggle');
  var mobileNavigation = document.getElementById('mobile-navigation');

  function closeMenu(restoreFocus) {
    if (!menuButton || !mobileNavigation) return;

    mobileNavigation.hidden = true;
    menuButton.setAttribute('aria-expanded', 'false');
    menuButton.setAttribute('aria-label', 'Open menu');

    if (restoreFocus) {
      menuButton.focus();
    }
  }

  if (menuButton && mobileNavigation) {
    menuButton.addEventListener('click', function () {
      var isOpen = menuButton.getAttribute('aria-expanded') === 'true';
      mobileNavigation.hidden = isOpen;
      menuButton.setAttribute('aria-expanded', String(!isOpen));
      menuButton.setAttribute('aria-label', isOpen ? 'Open menu' : 'Close menu');
    });

    mobileNavigation.querySelectorAll('a').forEach(function (link) {
      link.addEventListener('click', function () {
        closeMenu(false);
      });
    });

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && menuButton.getAttribute('aria-expanded') === 'true') {
        closeMenu(true);
      }
    });

    window.addEventListener('resize', function () {
      if (window.innerWidth > 1040 && menuButton.getAttribute('aria-expanded') === 'true') {
        closeMenu(false);
      }
    });
  }

  document.querySelectorAll('[data-current-year]').forEach(function (element) {
    element.textContent = String(new Date().getFullYear());
  });

  var config = window.SITE_CONFIG || {};
  var emailPattern = /^[^@\s]+@[^@.\s]+(?:\.[^@.\s]+)+$/;
  var contactEmail = typeof config.email === 'string' && emailPattern.test(config.email.trim())
    ? config.email.trim()
    : '';

  function setExternalLink(element, value) {
    if (typeof value !== 'string' || !value.trim()) return false;

    try {
      var url = new URL(value, window.location.href);
      if (url.protocol !== 'https:') return false;

      element.href = url.href;
      element.target = '_blank';
      element.rel = 'noopener noreferrer';
      return true;
    } catch (error) {
      return false;
    }
  }

  ['linkedin', 'github', 'company'].forEach(function (key) {
    document.querySelectorAll('[data-contact-link="' + key + '"]').forEach(function (element) {
      if (setExternalLink(element, config[key])) {
        element.hidden = false;
      }
    });
  });

  document.querySelectorAll('[data-contact-value]').forEach(function (element) {
    var key = element.getAttribute('data-contact-value');
    var value = config[key];

    if (key === 'email' && contactEmail) {
      element.href = 'mailto:' + contactEmail;
      element.textContent = contactEmail;
      element.classList.remove('muted');
    } else if (key === 'company') {
      setExternalLink(element, value);
    }
  });

  var form = document.getElementById('contact-form');

  if (form) {
    var notice = document.getElementById('form-notice');
    form.noValidate = true;
    if (contactEmail) {
      form.action = 'mailto:' + contactEmail;
    }
    var fieldNames = ['name', 'email', 'subject', 'message'];

    function fieldMessage(name) {
      var value = form.elements[name].value.trim();

      if (name === 'name' && !value) {
        return 'Please enter your name.';
      }
      if (name === 'email' && !emailPattern.test(value)) {
        return 'Enter a valid email address.';
      }
      if (name === 'subject' && !value) {
        return 'Please add a subject.';
      }
      if (name === 'message' && value.length < 20) {
        return 'Please add a little more context (at least 20 characters).';
      }

      return '';
    }

    function validateField(name) {
      var field = form.elements[name];
      var error = document.getElementById(name + '-error');
      var message = fieldMessage(name);

      field.setAttribute('aria-invalid', message ? 'true' : 'false');
      error.textContent = message;
      error.hidden = !message;

      if (message) {
        field.setAttribute('aria-describedby', error.id);
      } else {
        field.removeAttribute('aria-describedby');
      }

      return !message;
    }

    fieldNames.forEach(function (name) {
      form.elements[name].addEventListener('input', function () {
        if (form.elements[name].getAttribute('aria-invalid') === 'true') {
          validateField(name);
        }
      });
    });

    form.addEventListener('submit', function (event) {
      event.preventDefault();

      if (notice) {
        notice.hidden = true;
        notice.textContent = '';
      }

      var firstInvalidField = null;
      fieldNames.forEach(function (name) {
        if (!validateField(name) && !firstInvalidField) {
          firstInvalidField = form.elements[name];
        }
      });

      if (firstInvalidField) {
        firstInvalidField.focus();
        return;
      }

      if (!contactEmail) {
        if (notice) {
          notice.textContent = 'A contact email is not configured. Your message has not been sent.';
          notice.hidden = false;
        }
        return;
      }

      var name = form.elements.name.value.trim();
      var email = form.elements.email.value.trim();
      var subject = form.elements.subject.value.trim();
      var message = form.elements.message.value.trim();
      var body = 'Name: ' + name + '\nEmail: ' + email + '\n\n' + message;

      if (notice) {
        notice.textContent = 'Your email app should open with the message prepared. This website does not submit messages to a server.';
        notice.hidden = false;
      }

      window.location.href = 'mailto:' + contactEmail +
        '?subject=' + encodeURIComponent(subject) +
        '&body=' + encodeURIComponent(body);
    });
  }

  var revealNodes = document.querySelectorAll('.reveal');
  var prefersReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (!prefersReducedMotion && typeof IntersectionObserver === 'function' && revealNodes.length) {
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('revealed');
          observer.unobserve(entry.target);
        }
      });
    }, {
      threshold: 0.12,
      rootMargin: '0px 0px -4% 0px'
    });

    revealNodes.forEach(function (node) {
      observer.observe(node);
    });
  } else {
    revealNodes.forEach(function (node) {
      node.classList.add('revealed');
    });
  }

  document.body.classList.add('js-ready');
})();
