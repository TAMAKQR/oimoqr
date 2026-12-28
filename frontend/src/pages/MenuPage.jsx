import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { restaurantService } from '../services/restaurantService';
import customerService from '../services/customerService';
import { useCartStore } from '../store/cartStore';
import BannerSlider from '../components/BannerSlider';
import DishCard from '../components/DishCard';
import Cart from '../components/Cart';
import WorkingHoursSection from '../components/WorkingHoursSection';
import MenuSkeleton from '../components/MenuSkeleton';
import CustomerLoginModal from '../components/CustomerLoginModal';
import ImageWithLoader from '../components/ImageWithLoader';
import AddressAutocomplete from '../components/AddressAutocomplete';
import MapPicker from '../components/MapPicker';
import api from '../services/api';
import { getBusinessType } from '../utils/businessTypes';
import EmptyState from '../components/ui/EmptyState';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { useTheme } from '../theme/ThemeProvider';
import { cacheBustImage } from '../utils/imageCache';
import { useTranslation } from 'react-i18next';
import customerMenuResources from '../i18n/customerMenuResources';

const clamp = (value, min = 0, max = 1) => Math.min(Math.max(value, min), max);

const hexToHsl = (hex) => {
  const normalized = hex.replace('#', '');
  const bigint = parseInt(normalized, 16);
  const r = (bigint >> 16) & 255;
  const g = (bigint >> 8) & 255;
  const b = bigint & 255;
  const rNorm = r / 255;
  const gNorm = g / 255;
  const bNorm = b / 255;
  const max = Math.max(rNorm, gNorm, bNorm);
  const min = Math.min(rNorm, gNorm, bNorm);
  const delta = max - min;

  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (delta !== 0) {
    s = delta / (1 - Math.abs(2 * l - 1));
    switch (max) {
      case rNorm:
        h = ((gNorm - bNorm) / delta) % 6;
        break;
      case gNorm:
        h = (bNorm - rNorm) / delta + 2;
        break;
      default:
        h = (rNorm - gNorm) / delta + 4;
    }
    h *= 60;
  }

  return { h: (h + 360) % 360, s: Math.min(Math.max(s, 0), 1), l: Math.min(Math.max(l, 0), 1) };
};

const hslToHex = ({ h, s, l }) => {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;

  let r = 0;
  let g = 0;
  let b = 0;

  if (0 <= h && h < 60) {
    r = c; g = x; b = 0;
  } else if (60 <= h && h < 120) {
    r = x; g = c; b = 0;
  } else if (120 <= h && h < 180) {
    r = 0; g = c; b = x;
  } else if (180 <= h && h < 240) {
    r = 0; g = x; b = c;
  } else if (240 <= h && h < 300) {
    r = x; g = 0; b = c;
  } else {
    r = c; g = 0; b = x;
  }

  const toHex = (v) => {
    const val = Math.round((v + m) * 255);
    return val.toString(16).padStart(2, '0');
  };

  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
};

const buildPaletteFromBase = (baseHex = '#374B6A') => {
  const hsl = hexToHsl(baseHex);
  const steps = {
    50: 0.38,
    100: 0.32,
    200: 0.26,
    300: 0.2,
    400: 0.14,
    500: 0,
    600: -0.06,
    700: -0.12,
    800: -0.18,
    900: -0.24,
  };

  const palette = {};
  Object.entries(steps).forEach(([tone, delta]) => {
    const lightness = clamp(hsl.l + delta, 0.05, 0.95);
    palette[tone] = hslToHex({ h: hsl.h, s: hsl.s, l: lightness });
  });
  return palette;
};

const getCurrencySymbol = (currencyCode) => {
  const currencySymbols = {
    RUB: '₽',
    KZT: '₸',
    USD: '$',
    EUR: '€',
    GBP: '£',
    UAH: '₴',
    TRY: '₺',
    AMD: '֏',
    GEL: '₾',
    UZS: "so'm",
    KGS: 'с',
    VND: '₫',
  };
  return currencySymbols[currencyCode] || '₽';
};

const GUEST_DELIVERY_LOCATION_KEY = 'guest-delivery-location';
const GUEST_DELIVERY_LOCATION_PROMPT_KEY = 'guest-delivery-location-prompted';
const hasHouseNumber = (address = '') => /\d/.test(String(address || '').trim());
const formatCompactAddress = (address = '', emptyAddressLabel) => {
  const normalized = String(address || '').trim();
  if (!normalized) return emptyAddressLabel;
  const parts = normalized.split(',').map((part) => part.trim()).filter(Boolean);
  const partsWithoutCountry = parts.filter((part) => !/^(казахстан|kазақстан|kyrgyzstan|киргизия|россия)$/i.test(part));
  const source = partsWithoutCountry.length ? partsWithoutCountry : parts;
  const withHouseNumber = source.filter((part) => /\d/.test(part));

  if (withHouseNumber.length > 0) {
    const lastDetailed = withHouseNumber[withHouseNumber.length - 1];
    const detailedIndex = source.lastIndexOf(lastDetailed);
    const prev = detailedIndex > 0 ? source[detailedIndex - 1] : '';

    if (prev && !/\d/.test(prev) && !/(район|область|город|г\.)/i.test(prev)) {
      return `${prev}, ${lastDetailed}`;
    }

    return lastDetailed;
  }

  return source.slice(-2).join(', ') || normalized;
};

const LANGUAGE_LABELS = {
  ru: 'Русский',
  en: 'English',
  kg: 'Кыргызча',
  tr: 'Turkce'
};

const MenuPage = () => {
  const { subdomain } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const tableFromUrl = searchParams.get('table');
  const dineInParam = searchParams.has('dine_in');
  const orderMode = useCartStore((state) => state.orderMode);
  const setOrderMode = useCartStore((state) => state.setOrderMode);
  const cartItems = useCartStore((state) => state.items);
  const cartTotal = useCartStore((state) => state.getTotal());
  const cartItemCount = useCartStore((state) => state.getItemCount());
  const cartRestaurantId = useCartStore((state) => state.restaurantId);
  const switchRestaurant = useCartStore((state) => state.switchRestaurant);
  const { setTheme, themes, setCustomColors } = useTheme();
  const { t, i18n } = useTranslation();
  const [restaurant, setRestaurant] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedCategory, setSelectedCategory] = useState(null);
  const [selectedLanguage, setSelectedLanguage] = useState(null);
  const [availableLanguages, setAvailableLanguages] = useState([]);
  const [showLanguagePrompt, setShowLanguagePrompt] = useState(false);
  const [handledLanguagePromptRestaurantId, setHandledLanguagePromptRestaurantId] = useState(null);
  const [isCustomerLoggedIn, setIsCustomerLoggedIn] = useState(false);
  const [hasDeliveryAddress, setHasDeliveryAddress] = useState(false);
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [isDishModalOpen, setIsDishModalOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [guestDeliveryLocation, setGuestDeliveryLocation] = useState(null);
  const [guestAddressInput, setGuestAddressInput] = useState('');
  const [guestAddressCoords, setGuestAddressCoords] = useState(null);
  const [guestAddressCity, setGuestAddressCity] = useState('');
  const [isAutoLocating, setIsAutoLocating] = useState(false);
  const [showGuestMapModal, setShowGuestMapModal] = useState(false);
  const [showFulfillmentModal, setShowFulfillmentModal] = useState(false);
  const categoryRefs = useRef({});
  const categoryButtonRefs = useRef({});
  const categoryMenuRef = useRef(null);
  const searchInputRef = useRef(null);
  const isUserClick = useRef(false);
  const ticking = useRef(false);
  const prevResolvedRestaurantIdRef = useRef(null);
  const prevResolvedSubdomainRef = useRef(null);

  const isSearching = Boolean(searchTerm.trim());

  useEffect(() => {
    const city = String(restaurant?.city || '').trim();
    if (!city) return;
    setGuestAddressCity((prev) => String(prev || '').trim() || city);
  }, [restaurant?.city]);

  const visibleCategories = useMemo(() => {
    if (!restaurant) return [];

    return (restaurant.categories || [])
      .map((category) => ({
        ...category,
        dishes: (category.dishes || []).filter((dish) => !dish.stoppedAtRestaurant)
      }))
      .filter((category) => category.dishes.length > 0);
  }, [restaurant]);

  const filteredCategories = useMemo(() => {
    if (!restaurant) return [];
    if (!isSearching) return visibleCategories;

    const query = searchTerm.trim().toLowerCase();

    return visibleCategories
      .map((category) => {
        const dishes = category.dishes.filter((dish) => {
          const name = dish.name?.toLowerCase() || '';
          const desc = dish.description?.toLowerCase() || '';
          return name.includes(query) || desc.includes(query);
        });
        return { ...category, dishes };
      })
      .filter((category) => category.dishes.length > 0);
  }, [restaurant, visibleCategories, searchTerm, isSearching]);

  const categoriesToRender = isSearching ? filteredCategories : visibleCategories;

  const searchResults = useMemo(() => {
    if (!isSearching) return [];
    return filteredCategories.flatMap((category) =>
      category.dishes.map((dish) => ({
        ...dish,
        categoryName: category.name,
      }))
    );
  }, [filteredCategories, isSearching]);

  const loadGuestDeliveryLocation = useCallback(() => {
    try {
      const raw = localStorage.getItem(GUEST_DELIVERY_LOCATION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      const latitude = Number(parsed?.latitude);
      const longitude = Number(parsed?.longitude);
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
      return {
        latitude,
        longitude,
        address: parsed?.address || '',
        confirmed: Boolean(parsed?.confirmed),
        updatedAt: parsed?.updatedAt || null
      };
    } catch {
      return null;
    }
  }, []);

  const saveGuestDeliveryLocation = useCallback((latitude, longitude, address = '', confirmed = false) => {
    const payload = {
      latitude,
      longitude,
      address,
      confirmed,
      updatedAt: new Date().toISOString()
    };
    localStorage.setItem(GUEST_DELIVERY_LOCATION_KEY, JSON.stringify(payload));
    setGuestDeliveryLocation(payload);
  }, []);

  const reverseGeocodeByCoords = useCallback(async (latitude, longitude) => {
    const city = String(guestAddressCity || restaurant?.city || '').trim();
    try {
      const response = await api.get('/geolocation/geocode', {
        params: {
          address: `${longitude},${latitude}`,
          city: city || undefined,
          strictCity: Boolean(city)
        }
      });
      if (response.data?.found) {
        return {
          ok: true,
          address: response.data.formattedAddress || '',
          cityMismatch: false,
          message: ''
        };
      }
      if (response.data?.cityMismatch) {
        return {
          ok: false,
          address: '',
          cityMismatch: true,
          message: response.data?.message || (city
            ? t('customerMenu.addressCityMismatch', { city })
            : t('customerMenu.addressOutsideCity'))
        };
      }
    } catch {
      // ignore geocoder errors for guest helper
    }
    return {
      ok: false,
      address: '',
      cityMismatch: false,
      message: ''
    };
  }, [guestAddressCity, restaurant?.city, t]);

  const requestGuestLocation = useCallback(() => {
    if (!navigator?.geolocation) {
      setIsAutoLocating(false);
      toast.error(t('customerMenu.locationUnavailable'));
      setShowGuestMapModal(true);
      return;
    }

    setIsAutoLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const latitude = Number(position.coords?.latitude);
        const longitude = Number(position.coords?.longitude);
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
          setIsAutoLocating(false);
          toast.error(t('customerMenu.locatingError'));
          return;
        }

        (async () => {
          const reverse = await reverseGeocodeByCoords(latitude, longitude);
          if (reverse.cityMismatch) {
            setIsAutoLocating(false);
            toast.error(reverse.message || t('customerMenu.addressOutsideCity'));
            setShowGuestMapModal(true);
            return;
          }
          const formattedAddress = reverse.address || '';
          saveGuestDeliveryLocation(latitude, longitude, formattedAddress, false);
          setGuestAddressInput(formattedAddress || '');
          setGuestAddressCoords({ latitude, longitude });
          setIsAutoLocating(false);
          toast.success(t('customerMenu.checkAddress'));
        })();
      },
      () => {
        setIsAutoLocating(false);
        toast.error(t('customerMenu.locationPermissionError'));
        setShowGuestMapModal(true);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 300000 }
    );
  }, [saveGuestDeliveryLocation, reverseGeocodeByCoords, t]);

  const confirmGuestAddress = useCallback(async () => {
    const latitude = Number(guestAddressCoords?.latitude ?? guestDeliveryLocation?.latitude);
    const longitude = Number(guestAddressCoords?.longitude ?? guestDeliveryLocation?.longitude);

    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      toast.error(t('customerMenu.addressRequired'));
      return;
    }

    let finalAddress = guestAddressInput?.trim() || guestDeliveryLocation?.address || '';
    const city = String(guestAddressCity || restaurant?.city || '').trim();

    if (finalAddress) {
      try {
        const query = city ? `${city}, ${finalAddress}` : finalAddress;
        const geo = await api.get('/geolocation/geocode', {
          params: {
            address: query,
            city: city || undefined,
            strictCity: Boolean(city)
          }
        });
        if (geo.data?.found) {
          saveGuestDeliveryLocation(geo.data.latitude, geo.data.longitude, geo.data.formattedAddress || finalAddress, true);
          setGuestAddressCoords({ latitude: geo.data.latitude, longitude: geo.data.longitude });
          toast.success(t('customerMenu.addressConfirmed'));
          return;
        }
        if (geo.data?.cityMismatch) {
          toast.error(geo.data?.message || (city
            ? t('customerMenu.addressCityMismatch', { city })
            : t('customerMenu.addressOutsideCity')));
          return;
        }
      } catch {
        // fallback to existing coords
      }
    }

    const reverse = await reverseGeocodeByCoords(latitude, longitude);
    if (reverse.cityMismatch) {
      toast.error(reverse.message || (city
        ? t('customerMenu.addressCityMismatch', { city })
        : t('customerMenu.addressOutsideCity')));
      return;
    }
    if (!finalAddress && reverse.address) {
      finalAddress = reverse.address;
    }
    if (!hasHouseNumber(finalAddress)) {
      toast.error(t('customerMenu.streetHouseRequired'));
      return;
    }

    saveGuestDeliveryLocation(latitude, longitude, finalAddress, true);
    toast.success(t('customerMenu.addressConfirmed'));
  }, [guestAddressCoords, guestDeliveryLocation, guestAddressInput, saveGuestDeliveryLocation, reverseGeocodeByCoords, guestAddressCity, restaurant?.city, t]);

  const applyGuestMapLocation = useCallback(async () => {
    const latitude = Number(guestAddressCoords?.latitude ?? guestDeliveryLocation?.latitude);
    const longitude = Number(guestAddressCoords?.longitude ?? guestDeliveryLocation?.longitude);

    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      toast.error(t('customerMenu.selectMapPoint'));
      return;
    }

    const city = String(guestAddressCity || restaurant?.city || '').trim();
    const reverse = await reverseGeocodeByCoords(latitude, longitude);
    if (reverse.cityMismatch) {
      toast.error(reverse.message || (city
        ? t('customerMenu.addressCityMismatch', { city })
        : t('customerMenu.addressOutsideCity')));
      return;
    }
    const mapAddress = reverse.address || '';
    const finalAddress = mapAddress || guestAddressInput?.trim() || guestDeliveryLocation?.address || '';
    if (!hasHouseNumber(finalAddress)) {
      toast.error(t('customerMenu.streetHouseRequired'));
      return;
    }

    saveGuestDeliveryLocation(latitude, longitude, finalAddress, true);
    setGuestAddressInput(finalAddress);
    setGuestAddressCoords({ latitude, longitude });
    setShowGuestMapModal(false);
    toast.success(t('customerMenu.addressConfirmed'));
  }, [guestAddressCoords, guestDeliveryLocation, guestAddressInput, reverseGeocodeByCoords, saveGuestDeliveryLocation, guestAddressCity, restaurant?.city, t]);

  // Check customer login status
  useEffect(() => {
    setIsCustomerLoggedIn(customerService.isAuthenticated());
  }, []);

  useEffect(() => {
    const location = loadGuestDeliveryLocation();
    if (location) {
      setGuestDeliveryLocation(location);
      setGuestAddressInput(location.address || '');
      setGuestAddressCoords({ latitude: location.latitude, longitude: location.longitude });
    }
  }, [loadGuestDeliveryLocation]);

  // Для доставки адрес обязателен заранее
  useEffect(() => {
    if (!isCustomerLoggedIn) {
      setHasDeliveryAddress(false);
      return;
    }

    let isCancelled = false;

    const loadAddressAvailability = async () => {
      try {
        const profile = await customerService.getProfile();
        const savedAddresses = Array.isArray(profile?.savedAddresses) ? profile.savedAddresses : [];
        const hasAnyAddress = savedAddresses.some((address) => String(address?.address || '').trim().length > 0);

        if (!isCancelled) {
          setHasDeliveryAddress(hasAnyAddress);
        }
      } catch {
        if (!isCancelled) {
          setHasDeliveryAddress(false);
        }
      }
    };

    loadAddressAvailability();

    return () => {
      isCancelled = true;
    };
  }, [isCustomerLoggedIn]);

  // Определяем режим: заказ в зале (?table=X или ?dine_in), доставка или самовывоз
  useEffect(() => {
    if (tableFromUrl) {
      setOrderMode('dine_in', tableFromUrl);
    } else if (dineInParam) {
      setOrderMode('dine_in', null);
    } else if (
      orderMode === 'dine_in'
      && restaurant?.businessType
      && restaurant.businessType !== 'HOTEL'
    ) {
      setOrderMode(null, null);
    }
  }, [tableFromUrl, dineInParam, orderMode, restaurant?.businessType, setOrderMode]);

  // Для отеля по умолчанию — заказ в номер (dine_in). Номер комнаты можно уточнить в корзине.
  useEffect(() => {
    if (orderMode !== null) return;
    if (!restaurant) return;
    if (restaurant.businessType !== 'HOTEL') return;
    if (tableFromUrl || dineInParam) return;
    setOrderMode('dine_in', null);
  }, [orderMode, restaurant?.businessType, tableFromUrl, dineInParam, setOrderMode]);

  useEffect(() => {
    if (orderMode !== 'delivery') return;

    const alreadyPrompted = localStorage.getItem(GUEST_DELIVERY_LOCATION_PROMPT_KEY) === '1';
    if (alreadyPrompted) return;
    if (guestDeliveryLocation) return;

    localStorage.setItem(GUEST_DELIVERY_LOCATION_PROMPT_KEY, '1');
    requestGuestLocation();
  }, [orderMode, guestDeliveryLocation, requestGuestLocation]);

  useEffect(() => {
    if (isSearchOpen && searchInputRef.current) {
      searchInputRef.current.focus();
    }
  }, [isSearchOpen]);

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setIsSearchOpen(false);
        setSearchTerm('');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // ✅ ОПТИМИЗАЦИЯ: useCallback предотвращает лишние перерендеры
  const loadRestaurant = useCallback(async (language) => {
    try {
      setLoading(true);
      setError('');
      const guestLat = Number(guestDeliveryLocation?.latitude);
      const guestLon = Number(guestDeliveryLocation?.longitude);
      const useGuestCoords = !customerService.isAuthenticated()
        && orderMode === 'delivery'
        && Number.isFinite(guestLat)
        && Number.isFinite(guestLon);

      const data = await restaurantService.getBySubdomain(
        subdomain,
        language,
        useGuestCoords
          ? { latitude: guestLat, longitude: guestLon, forceRefresh: true }
          : {}
      );
      setRestaurant(data);
      if (data.primaryColor) {
        const palette = buildPaletteFromBase(data.primaryColor);
        setCustomColors(palette);
        setTheme('custom');
      } else if (themes?.custom?.colors) {
        setTheme('default');
        setCustomColors(themes.custom.colors);
      }
      // Сохраняем последний посещенный ресторан для клиентской авторизации
      if (data?.id) {
        const payload = {
          id: data.id,
          subdomain: data.subdomain,
          name: data.name,
          description: data.description,
          logo: data.logo,
          businessType: data.businessType,
        };
        localStorage.setItem('customer-last-restaurant', JSON.stringify(payload));
      }
      if (data.languages && data.languages.length > 0) {
        setAvailableLanguages(data.languages);
      }
      if (data.categories && data.categories.length > 0) {
        const firstVisibleCategory = data.categories.find(
          (category) => (category.dishes || []).some((dish) => !dish.stoppedAtRestaurant)
        );
        setSelectedCategory(firstVisibleCategory?.id || data.categories[0].id);
      }
    } catch (err) {
      setError(err.response?.data?.error || '');
    } finally {
      setLoading(false);
    }
  }, [subdomain, navigate, orderMode, guestDeliveryLocation, setCustomColors, setTheme, themes]);

  // ✅ ОПТИМИЗАЦИЯ: Один useEffect для загрузки - избегаем дублирования
  useEffect(() => {
    loadRestaurant(selectedLanguage);
  }, [subdomain, selectedLanguage, loadRestaurant]);

  useEffect(() => {
    const language = selectedLanguage || restaurant?.defaultLanguage;
    if (!language) return;

    const overrides = restaurant?.uiTranslations?.[language] || {};
    i18n.addResourceBundle(language, 'translation', {
      customerMenu: { ...customerMenuResources[language], ...overrides }
    }, true, true);

    i18n.changeLanguage(language);
  }, [selectedLanguage, restaurant?.defaultLanguage, restaurant?.uiTranslations, i18n]);

  useEffect(() => {
    if (!restaurant?.id || handledLanguagePromptRestaurantId === restaurant.id) return;
    setShowLanguagePrompt(Boolean(restaurant.showLanguagePopup && availableLanguages.length > 1));
  }, [restaurant?.id, restaurant?.showLanguagePopup, availableLanguages, handledLanguagePromptRestaurantId]);

  const closeLanguagePrompt = () => {
    if (restaurant?.id) {
      setHandledLanguagePromptRestaurantId(restaurant.id);
    }
    setShowLanguagePrompt(false);
  };

  const handlePromptLanguageSelect = (languageCode) => {
    setSelectedLanguage(languageCode);
    closeLanguagePrompt();
  };

  // Определение ближайшего филиала по адресу авторизованного клиента
  useEffect(() => {
    if (!restaurant || !restaurant.subdomain || tableFromUrl || dineInParam || orderMode !== 'delivery') return;
    if (!customerService.isAuthenticated()) return;

    let isCancelled = false;

    const resolveNearestBySavedAddress = async () => {
      try {
        const profile = await customerService.getProfile();
        const savedAddresses = Array.isArray(profile?.savedAddresses) ? profile.savedAddresses : [];
        const selectedAddress = savedAddresses.find((address) => address?.isDefault) || savedAddresses[0];

        const latitude = Number(selectedAddress?.latitude);
        const longitude = Number(selectedAddress?.longitude);

        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
          return;
        }

        const nearestData = await restaurantService.getBySubdomain(
          restaurant.subdomain,
          selectedLanguage,
          { latitude, longitude, forceRefresh: true }
        );

        if (!isCancelled && nearestData?.id && restaurant.id && nearestData.id !== restaurant.id) {
          setRestaurant(nearestData);
        }
      } catch (e) {
        // Игнорируем ошибки профиля/адреса чтобы меню продолжало открываться
      }
    };

    resolveNearestBySavedAddress();

    return () => {
      isCancelled = true;
    };
  }, [restaurant?.id, restaurant?.subdomain, selectedLanguage, tableFromUrl, dineInParam, orderMode]);

  const displayRestaurant = restaurant;
  const businessTypeCfg = getBusinessType(displayRestaurant?.businessType);
  const deliveryAvailable = Boolean(displayRestaurant?.deliveryEnabled);
  const isCartForCurrentRestaurant =
    !cartRestaurantId || !displayRestaurant?.id || cartRestaurantId === displayRestaurant.id;
  const effectiveCartItemCount = isCartForCurrentRestaurant ? cartItemCount : 0;
  const effectiveCartTotal = isCartForCurrentRestaurant ? cartTotal : 0;
  const isDeliveryMode = orderMode === 'delivery';
  const isPickupMode = orderMode === 'pickup';
  const hasSelectedFulfillmentMode = isDeliveryMode || isPickupMode;
  const needsFulfillmentChoice = !hasSelectedFulfillmentMode && orderMode !== 'dine_in';
  const hasGuestDeliveryLocation = Boolean(
    Number.isFinite(Number(guestDeliveryLocation?.latitude))
    && Number.isFinite(Number(guestDeliveryLocation?.longitude))
  );
  const isGuestAddressConfirmed = Boolean(guestDeliveryLocation?.confirmed);
  const hasConfirmedGuestDeliveryLocation = hasGuestDeliveryLocation && Boolean(guestDeliveryLocation?.confirmed);
  const canAddToCart = orderMode === null
    || orderMode === 'dine_in'
    || isPickupMode
    || (isDeliveryMode && deliveryAvailable && (isCustomerLoggedIn ? hasDeliveryAddress : hasConfirmedGuestDeliveryLocation));

  useEffect(() => {
    if (!displayRestaurant || displayRestaurant.businessType === 'HOTEL' || tableFromUrl || dineInParam) return;
    if (!deliveryAvailable && orderMode !== 'pickup') {
      setOrderMode('pickup', null);
    }
  }, [displayRestaurant, deliveryAvailable, orderMode, tableFromUrl, dineInParam, setOrderMode]);

  const handleAddToCartBlocked = () => {
    if (!isDeliveryMode) return;

    if (!isCustomerLoggedIn) {
      if (!hasGuestDeliveryLocation) {
        toast.error(t('customerMenu.noDeliveryAddress'));
        if (!isAutoLocating) requestGuestLocation();
        return;
      }

      toast.error(t('customerMenu.confirmAddress'));
      return;
    }

    toast.error(t('customerMenu.profileAddress'));
    navigate('/customer/profile');
  };

  const handleModalStateChange = useCallback((isOpen) => {
    setIsDishModalOpen(isOpen);
  }, []);

  const currencySymbol = getCurrencySymbol(displayRestaurant?.currency);
  const minOrderAmount = displayRestaurant?.minOrderAmount || 0;
  const isBelowMinimum = orderMode === 'delivery' && minOrderAmount > 0 && effectiveCartTotal < minOrderAmount;

  // If geo-based branch selection changes within the same subdomain, re-bind cart to the new serving point.
  useEffect(() => {
    if (!displayRestaurant?.id) return;

    const previousRestaurantId = prevResolvedRestaurantIdRef.current;
    const previousSubdomain = prevResolvedSubdomainRef.current;
    const sameSubdomainSession = previousSubdomain && previousSubdomain === subdomain;

    if (
      sameSubdomainSession &&
      previousRestaurantId &&
      previousRestaurantId !== displayRestaurant.id &&
      orderMode !== 'dine_in' &&
      cartItemCount > 0 &&
      cartRestaurantId === previousRestaurantId
    ) {
      switchRestaurant(displayRestaurant.id, displayRestaurant.name);
      setOrderMode(orderMode, null);
      toast(orderMode === 'delivery'
        ? t('customerMenu.deliveryPointUpdated')
        : t('customerMenu.pickupPointUpdated'), {
        icon: '📍',
      });
    }

    prevResolvedRestaurantIdRef.current = displayRestaurant.id;
    prevResolvedSubdomainRef.current = subdomain;
  }, [displayRestaurant?.id, displayRestaurant?.name, subdomain, orderMode, cartItemCount, cartRestaurantId, switchRestaurant, setOrderMode]);

  const getDisplayDishForOrderMode = useCallback((dish) => {
    const displayDish = { ...dish };
    const isOffPremiseMode = orderMode !== 'dine_in';

    if (isOffPremiseMode && dish.deliveryPrice !== null && dish.deliveryPrice !== undefined) {
      displayDish.price = dish.deliveryPrice;
    }

    if (Array.isArray(dish.modifiers)) {
      displayDish.modifiers = dish.modifiers.map((modifier) => ({
        ...modifier,
        options: Array.isArray(modifier.options)
          ? modifier.options
            .filter((option) => option?.available !== false)
            .map((option) => ({
              ...option,
              price: isOffPremiseMode && option.deliveryPrice !== null && option.deliveryPrice !== undefined
                ? option.deliveryPrice
                : option.price
            }))
          : []
      }));
    }

    return displayDish;
  }, [orderMode]);

  // Плавное переключение категорий при скролле с помощью Intersection Observer
  useEffect(() => {
    if (!restaurant || restaurant.categories.length === 0) return;

    const observerOptions = {
      root: null,
      rootMargin: '-100px 0px -50% 0px',
      threshold: 0
    };

    const observerCallback = (entries) => {
      // Игнорируем изменения если пользователь только что кликнул на категорию
      if (isUserClick.current) return;

      // Используем requestAnimationFrame для оптимизации
      if (!ticking.current) {
        requestAnimationFrame(() => {
          // Находим самую верхнюю видимую категорию
          const visibleEntries = entries.filter(entry => entry.isIntersecting);
          if (visibleEntries.length > 0) {
            // Сортируем по позиции на экране (самая верхняя первая)
            visibleEntries.sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
            const topEntry = visibleEntries[0];
            const categoryId = topEntry.target.dataset.categoryId;

            // Обновляем state только если категория действительно изменилась
            setSelectedCategory(prev => prev === categoryId ? prev : categoryId);

            // Автоматически скроллим горизонтальное меню к активной кнопке
            const categoryButton = categoryButtonRefs.current[categoryId];
            const categoryMenu = categoryMenuRef.current;

            if (categoryButton && categoryMenu) {
              const menuRect = categoryMenu.getBoundingClientRect();
              const buttonRect = categoryButton.getBoundingClientRect();
              const buttonRelativeLeft = buttonRect.left - menuRect.left + categoryMenu.scrollLeft;
              const targetScrollLeft = buttonRelativeLeft - (menuRect.width / 2) + (buttonRect.width / 2);

              // Используем instant вместо smooth для лучшей производительности
              categoryMenu.scrollTo({
                left: targetScrollLeft,
                behavior: 'instant'
              });
            }
          }
          ticking.current = false;
        });
        ticking.current = true;
      }
    };

    const observer = new IntersectionObserver(observerCallback, observerOptions);

    // Наблюдаем за всеми секциями категорий
    Object.values(categoryRefs.current).forEach((ref) => {
      if (ref) observer.observe(ref);
    });

    return () => observer.disconnect();
  }, [restaurant]);

  // Обработка клика на категорию
  const handleCategoryClick = (categoryId) => {
    isUserClick.current = true;
    setSelectedCategory(categoryId);

    // Плавный скролл к категории
    const categoryElement = categoryRefs.current[categoryId];
    if (categoryElement) {
      const yOffset = -80; // Отступ для sticky header
      const y = categoryElement.getBoundingClientRect().top + window.pageYOffset + yOffset;
      window.scrollTo({ top: y, behavior: 'smooth' });
    }

    // Сбрасываем флаг через 1 секунду
    setTimeout(() => {
      isUserClick.current = false;
    }, 1000);
  };

  const navigateToCheckout = () => {
    navigate('/checkout', {
      state: {
        restaurant: displayRestaurant,
        items: cartItems,
        total: effectiveCartTotal,
        currency: currencySymbol,
      },
    });
  };

  const handleFulfillmentSelection = (mode) => {
    setOrderMode(mode, null);
    setShowFulfillmentModal(false);
    navigateToCheckout();
  };

  const handleDesktopCheckout = () => {
    if (!isCartForCurrentRestaurant) {
      toast.error(t('customerMenu.basketOtherPoint'));
      return;
    }
    if (needsFulfillmentChoice) {
      setShowFulfillmentModal(true);
      return;
    }
    if (!effectiveCartItemCount || isBelowMinimum) return;

    navigateToCheckout();
  };

  if (loading) {
    return <MenuSkeleton />;
  }

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F6F7F9] px-4">
        <div className="w-full max-w-md rounded-3xl border border-gray-200 bg-white p-7 text-center shadow-surface">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-error-50 text-error-600">
            <svg className="h-7 w-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v4m0 4h.01M10.3 3.7 2.6 17a2 2 0 0 0 1.73 3h15.34a2 2 0 0 0 1.73-3L13.7 3.7a2 2 0 0 0-3.4 0Z" />
            </svg>
          </div>
          <h2 className="text-xl font-bold text-gray-950">{t('customerMenu.menuLoadError')}</h2>
          <p className="mt-2 text-sm leading-6 text-gray-500">{error || t('customerMenu.menuLoadError')}</p>
          <Button type="button" onClick={() => loadRestaurant(selectedLanguage)} variant="primary" size="lg" className="mt-6 w-full">
            {t('customerMenu.retry')}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen justify-center bg-[#EEF0F3]">
      {/* Responsive container: mobile-first with desktop expansion */}
      <div className="relative min-h-screen w-full max-w-[480px] bg-[#FAFAF9] shadow-2xl lg:max-w-[1180px] lg:shadow-xl">
        {showLanguagePrompt && availableLanguages.length > 1 && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 px-4">
            <div className="w-full max-w-sm rounded-2xl bg-white shadow-2xl border border-gray-100 p-5">
              <div className="flex items-start justify-between gap-4 mb-4">
                <div>
                  <h2 className="text-lg font-bold text-gray-900">{t('customerMenu.selectLanguage')}</h2>
                </div>
                <button
                  type="button"
                  onClick={closeLanguagePrompt}
                  className="flex h-11 w-11 items-center justify-center rounded-xl border border-gray-200 text-gray-500 hover:bg-gray-50"
                  aria-label={t('customerMenu.close')}
                >
                  <span className="text-xl leading-none">&times;</span>
                </button>
              </div>

              <div className="grid gap-2">
                {availableLanguages.map((lang) => {
                  const languageCode = lang.languageCode;
                  const isActive = languageCode === (selectedLanguage || restaurant?.defaultLanguage);

                  return (
                    <Button
                      key={languageCode}
                      type="button"
                      variant={isActive ? 'primary' : 'secondary'}
                      size="sm"
                      onClick={() => handlePromptLanguageSelect(languageCode)}
                    >
                      <span className="font-semibold">{LANGUAGE_LABELS[languageCode] || languageCode.toUpperCase()}</span>
                      <span className="text-xs font-bold uppercase text-gray-400">{languageCode}</span>
                    </Button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Language Switcher - Top Left */}
        {availableLanguages.length > 0 && (
          <div className="fixed left-3 top-3 z-40 rounded-xl border border-gray-200 bg-white/95 shadow-md backdrop-blur">
            <select
              value={selectedLanguage || restaurant?.defaultLanguage || availableLanguages[0]?.languageCode}
              onChange={(e) => setSelectedLanguage(e.target.value)}
              aria-label={t('customerMenu.language')}
              className="min-h-11 cursor-pointer rounded-xl border-0 bg-transparent px-3 py-2 text-sm font-semibold uppercase text-gray-700 focus:outline-none"
            >
              {availableLanguages.map(lang => (
                <option key={lang.languageCode} value={lang.languageCode}>
                  {lang.languageCode.toUpperCase()}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Customer Profile Button - Top Right */}
        <div className="fixed right-3 top-3 z-40">
          <div className="flex items-center gap-2">
            {isCustomerLoggedIn ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => navigate('/customer/profile')}
                title={t('customerMenu.personalAccount')}
                aria-label={t('customerMenu.personalAccount')}
              >
                <svg className="w-5 h-5 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                </svg>
              </Button>
            ) : (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowLoginModal(true)}
                title={t('customerMenu.login')}
                aria-label={t('customerMenu.login')}
              >
                <svg className="w-5 h-5 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                </svg>
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setIsSearchOpen(true)}
              aria-label={t('customerMenu.openSearch')}
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-4.35-4.35m0 0A7.5 7.5 0 104.5 4.5a7.5 7.5 0 0012.15 12.15z" />
              </svg>
            </Button>
          </div>
        </div>

        {/* Login Modal */}
        <CustomerLoginModal
          isOpen={showLoginModal}
          onClose={() => setShowLoginModal(false)}
          restaurantId={displayRestaurant.id}
          onLoginSuccess={() => {
            setIsCustomerLoggedIn(true);
            setShowLoginModal(false);
          }}
        />

        {/* Banner Slider */}
        <BannerSlider banners={displayRestaurant.banners} />

        {orderMode !== 'dine_in' && (
          <div className="px-4 pt-4">
            <div className="rounded-2xl border border-neutral-200 bg-white p-1.5 shadow-sm">
              <div className="mb-3 text-sm font-semibold text-neutral-700">{t('customerMenu.fulfillmentMethod')}</div>
              <div className={`grid grid-cols-2 gap-1 ${deliveryAvailable ? '' : 'flex flex-col gap-1'}`}>
                {deliveryAvailable && (
                  <Button
                    type="button"
                    variant={isDeliveryMode ? 'primary' : 'secondary'}
                    size="sm"
                    onClick={() => setOrderMode('delivery', null)}
                  >
                    {t('customerMenu.delivery')}
                  </Button>
                )}
                <Button
                  type="button"
                  variant={isPickupMode ? 'primary' : 'secondary'}
                  size="sm"
                  onClick={() => setOrderMode('pickup', null)}
                >
                   {t('customerMenu.pickup')}
                </Button>
              </div>
              {isPickupMode && (
                <p className="mt-3 text-xs text-neutral-500">
                  {t('customerMenu.pickupInfo')}
                </p>
              )}
            </div>
          </div>
        )}

        {!isCustomerLoggedIn && isDeliveryMode && (
          <div className="px-4 pt-3">
            {!hasGuestDeliveryLocation && (
              <div className="space-y-2">
                <Button
                  onClick={requestGuestLocation}
                  disabled={isAutoLocating}
                  variant="primary"
                  size="sm"
                  className="w-full"
                >
                  {isAutoLocating ? t('customerMenu.locatingAddress') : t('customerMenu.detectAddress')}
                </Button>
                <Button
                  onClick={() => setShowGuestMapModal(true)}
                  variant="secondary"
                  size="sm"
                  className="w-full"
                >
                  {t('customerMenu.manualAddress')}
                </Button>
              </div>
            )}

            {hasGuestDeliveryLocation && (
              <div
                className={`rounded-xl border px-3 py-2.5 transition-colors ${isGuestAddressConfirmed
                    ? 'border-emerald-200 bg-emerald-50/60'
                    : 'border-gray-200 bg-white'
                  }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`inline-flex h-2.5 w-2.5 rounded-full shrink-0 ${isGuestAddressConfirmed ? 'bg-emerald-500' : 'bg-amber-500'
                      }`}
                  />
                  <button
                    onClick={() => setShowGuestMapModal(true)}
                    className="flex-1 min-w-0 truncate text-left text-sm font-semibold text-gray-900"
                    title={guestDeliveryLocation?.address || ''}
                  >
                    {formatCompactAddress(
                      guestDeliveryLocation?.address,
                      t('customerMenu.addressMapHint')
                    )}
                  </button>
                  <button
                    onClick={() => setShowGuestMapModal(true)}
                    className="h-9 w-9 shrink-0 rounded-full border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 transition-colors flex items-center justify-center"
                    aria-label={t('customerMenu.address')}
                    title={t('customerMenu.address')}
                  >
                    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M12 20h9" />
                      <path d="m16.5 3.5 4 4L7 21H3v-4z" />
                    </svg>
                  </button>
                </div>

                {!isGuestAddressConfirmed && (
                  <button
                    onClick={confirmGuestAddress}
                    className="mt-2 w-full rounded-lg py-2.5 bg-primary-600 text-white text-sm font-semibold hover:bg-primary-700 transition-colors"
                  >
                    {t('customerMenu.confirm')}
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Restaurant Info */}
        <div className="bg-white rounded-2xl shadow-sm border border-neutral-100 p-5 mb-6">
          <div className="flex items-start gap-4 mb-4">
            {displayRestaurant.logo && (
              <div className="relative w-20 h-20 flex-shrink-0">
                <img
                  src={cacheBustImage(displayRestaurant.logo)}
                  alt={`${displayRestaurant.name} logo`}
                  className="w-full h-full object-contain rounded-xl bg-neutral-50 p-1 flex-shrink-0 border border-neutral-200"
                />
              </div>
            )}
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-2 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-bold text-neutral-900 break-words">{displayRestaurant.name}</h1>
                <WorkingHoursSection restaurant={displayRestaurant} />
              </div>
              {displayRestaurant.address && (
                <p className="mb-1 flex items-start gap-2 text-sm text-neutral-500">
                  <svg aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-neutral-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 21s6-5.1 6-11a6 6 0 10-12 0c0 5.9 6 11 6 11z" />
                    <circle cx="12" cy="10" r="2" />
                  </svg>
                  <span className="break-words">{displayRestaurant.address}</span>
                </p>
              )}
              {displayRestaurant.phone && (
                <p className="mb-2 flex items-center gap-2 text-sm text-neutral-500">
                  <svg aria-hidden="true" className="h-4 w-4 shrink-0 text-neutral-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M8.4 3.5H5.8A2.3 2.3 0 003.5 5.8C3.5 13.9 10.1 20.5 18.2 20.5a2.3 2.3 0 002.3-2.3v-2.6l-4.2-1.1-1.2 2.2a13.8 13.8 0 01-7.8-7.8l2.2-1.2-1.1-4.2z" />
                  </svg>
                  <span className="break-words">{displayRestaurant.phone}</span>
                </p>
              )}
            </div>
          </div>
            {/* Social Links */}
            {(displayRestaurant.instagram || displayRestaurant.facebook || displayRestaurant.whatsapp) && (
              <div className="flex flex-wrap gap-2 mt-3">
                {displayRestaurant.instagram && (
                  <a
                    href={`https://www.instagram.com/${displayRestaurant.instagram.replace('@', '')}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex h-11 w-11 items-center justify-center rounded-full border border-primary-200 bg-white text-primary-700 shadow-sm transition-transform hover:-translate-y-0.5 hover:border-primary-400 hover:shadow"
                  >
                    <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="3" y="3" width="18" height="18" rx="5" ry="5" />
                      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                      <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
                    </svg>
                  </a>
                )}
                {displayRestaurant.facebook && (
                  <a
                    href={`https://www.facebook.com/${displayRestaurant.facebook}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex h-11 w-11 items-center justify-center rounded-full border border-primary-200 bg-white text-primary-700 shadow-sm transition-transform hover:-translate-y-0.5 hover:border-primary-400 hover:shadow"
                  >
                    <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M13 10h2.5l.5-3H13V5.5c0-.9.3-1.5 1.6-1.5H16V1.2C15.3 1.1 14.1 1 13 1c-2.7 0-4 1.6-4 4.3V7H7v3h2v9h4z" />
                    </svg>
                  </a>
                )}
                {displayRestaurant.whatsapp && (
                  <a
                    href={`https://wa.me/${displayRestaurant.whatsapp.replace(/\D/g, '')}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex h-11 w-11 items-center justify-center rounded-full border border-primary-200 bg-white text-primary-700 shadow-sm transition-transform hover:-translate-y-0.5 hover:border-primary-400 hover:shadow"
                  >
                    <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
                    </svg>
                  </a>
                )}
              </div>
            )}
          </div>

        {/* Category Groups — Stories стиль */}
        {displayRestaurant.categoryGroups && displayRestaurant.categoryGroups.length > 0 && (
          <div className="px-4 py-5 bg-neutral-50">
            <div className="flex gap-4 overflow-x-auto scrollbar-hide scroll-smooth pb-3">
              {displayRestaurant.categoryGroups.map((group) => {
                const dishCount = group.categories?.reduce((sum, cat) =>
                  sum + ((cat.dishes || []).filter((dish) => !dish.stoppedAtRestaurant).length || 0), 0
                ) || 0;

                return (
                  <button
                    key={group.id}
                    onClick={() => {
                      if (group.categories && group.categories.length > 0) {
                        handleCategoryClick(group.categories[0].id);
                      }
                    }}
                    className="flex flex-col items-center flex-shrink-0 w-20 group"
                  >
                    {group.image ? (
                      <div className="relative mb-2">
                        <div className="w-[72px] h-[72px] rounded-full bg-gradient-to-tr from-primary-400 via-primary-500 to-primary-600 p-[2.5px] group-focus:scale-95 transition-transform">
                          <div className="w-full h-full rounded-full bg-white p-[2px]">
                            <div className="w-full h-full rounded-full overflow-hidden">
                              <ImageWithLoader
                                src={cacheBustImage(group.image, { width: 160, height: 160, quality: 'auto:good' })}
                                alt={group.name}
                                loading="lazy"
                                className="w-full h-full object-cover"
                              />
                            </div>
                          </div>
                        </div>

                        {dishCount > 0 && (
                          <div className="absolute -bottom-1 -right-1 bg-primary-600 text-white text-[10px] font-bold rounded-full w-5 h-5 flex items-center justify-center shadow-lg border-2 border-white">
                            {dishCount}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="w-[72px] h-[72px] rounded-full bg-neutral-200 flex items-center justify-center mb-2 group-focus:scale-95 transition-transform text-neutral-400">
                        <svg aria-hidden="true" className="h-7 w-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M3.5 7.5h6l1.8 2H20.5v8a2 2 0 01-2 2h-13a2 2 0 01-2-2v-10z" />
                        </svg>
                      </div>
                    )}

                    <div className="text-center w-full">
                      <h3 className="font-semibold text-[11px] leading-tight text-neutral-800 line-clamp-2 px-1">
                        {group.name}
                      </h3>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Categories */}
        <div className="bg-white/95 backdrop-blur-sm border-b sticky top-0 z-40 shadow-sm">
          <div className="px-4">
            <div
              ref={categoryMenuRef}
              className="flex gap-2 overflow-x-auto py-3 pl-[4px] scrollbar-hide scroll-smooth"
            >
              {visibleCategories.map((category) => (
                <Button
                  key={category.id}
                  ref={(el) => (categoryButtonRefs.current[category.id] = el)}
                  variant={selectedCategory === category.id ? 'primary' : 'secondary'}
                  size="sm"
                  onClick={() => handleCategoryClick(category.id)}
                >
                  {category.name}
                </Button>
              ))}
              {visibleCategories.length === 0 && (
                <div className="px-4 py-2 rounded-full bg-neutral-100 text-neutral-400 text-xs font-medium animate-pulse">
                  {t('customerMenu.noCategories')}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* All Categories with Dishes */}
        <div className="lg:grid lg:grid-cols-[220px_minmax(0,1fr)_300px] lg:gap-6 lg:px-6 lg:py-6">
          <aside className="hidden lg:block">
            <div className="sticky top-24 rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-neutral-400 mb-4 px-2">{t('customerMenu.categories')}</p>
              <div className="space-y-1">
                {visibleCategories.map((category) => (
                  <Button
                    key={`desktop-nav-${category.id}`}
                    variant={selectedCategory === category.id ? 'primary' : 'ghost'}
                    size="sm"
                    onClick={() => handleCategoryClick(category.id)}
                    className="w-full text-left"
                  >
                    {category.name}
                  </Button>
                ))}
                {visibleCategories.length === 0 && (
                  <div className="px-3 py-2 rounded-lg bg-neutral-50 text-neutral-400 text-xs font-medium animate-pulse">
                    {t('customerMenu.noCategories')}
                  </div>
                )}
              </div>
            </div>
          </aside>

          <div className={`${displayRestaurant.menuCardStyle === 'gallery' ? 'px-2 sm:px-3 lg:px-0' : 'px-4 lg:px-0'} py-6 pb-20 sm:pb-6 lg:py-0`}>
            {!isSearching && visibleCategories.length === 0 ? (
              <EmptyState
                 icon=""
                title={t('customerMenu.emptyMenuTitle')}
                description={t('customerMenu.emptyMenuDescription')}
              />
            ) : (
              <>
                {!isSearching && visibleCategories.map((category) => (
                  <div
                    key={category.id}
                    ref={(el) => (categoryRefs.current[category.id] = el)}
                    data-category-id={category.id}
                    className="mb-12"
                  >
                    <h2 className="text-xl font-bold mb-4 break-words">{category.name}</h2>
                    {category.description && (
                      <p className="text-sm text-neutral-500 mb-4 break-words">{category.description}</p>
                    )}

                    {category.dishes.length === 0 ? (
                      <div className="flex flex-col items-center justify-center py-12 text-center">
                        <div className="w-12 h-12 rounded-full bg-neutral-100 flex items-center justify-center text-neutral-300 text-xl mb-3">
                          🍽️
                        </div>
                        <p className="text-sm text-neutral-500 font-medium">
                          {t('customerMenu.noDishesInCategory')}
                        </p>
                      </div>
                    ) : (
                      <div className={`${displayRestaurant.menuCardStyle === 'gallery' ? 'grid grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-3 items-stretch' : 'gap-4'} ${displayRestaurant.menuCardStyle === 'vertical'
                        ? 'grid grid-cols-1'
                        : displayRestaurant.menuCardStyle === 'grid'
                          ? 'grid grid-cols-2 lg:grid-cols-3'
                          : displayRestaurant.menuCardStyle === 'gallery'
                            ? 'grid grid-cols-2 lg:grid-cols-3'
                            : 'flex flex-col'
                      }`}>
                        {category.dishes.map((dish) => (
                          <DishCard
                            key={dish.id}
                            dish={getDisplayDishForOrderMode(dish)}
                            currency={currencySymbol}
                            style={displayRestaurant.menuCardStyle || 'horizontal'}
                            restaurantId={displayRestaurant.id}
                            restaurantName={displayRestaurant.name}
                            canAddToCart={canAddToCart}
                            onAddToCartBlocked={handleAddToCartBlocked}
                            onFavoriteToggle={(action) => {
                              if (action === 'login') {
                                setShowLoginModal(true);
                              }
                            }}
                            onModalStateChange={handleModalStateChange}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </>
            )}
              {isSearching && (
                <div className="space-y-10">
                {categoriesToRender.length === 0 && (
                  <div className="text-center text-gray-500 py-10">
                    {t('customerMenu.searchNoResults')}
                  </div>
                )}

                {categoriesToRender.map((category) => (
                  <div key={category.id} className="mb-4">
                    <h2 className="text-lg font-semibold mb-3 break-words">{category.name}</h2>
                    <div className={`${displayRestaurant.menuCardStyle === 'gallery' ? 'grid grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-3 items-stretch' : 'gap-4'} ${displayRestaurant.menuCardStyle === 'vertical'
                      ? 'grid grid-cols-1'
                      : displayRestaurant.menuCardStyle === 'grid'
                        ? 'grid grid-cols-2 lg:grid-cols-3'
                        : displayRestaurant.menuCardStyle === 'gallery'
                          ? 'grid grid-cols-2 lg:grid-cols-3'
                          : 'flex flex-col'
                      }`}>
                      {category.dishes.map((dish) => (
                        <DishCard
                            key={dish.id}
                            dish={getDisplayDishForOrderMode(dish)}
                            currency={currencySymbol}
                            style={displayRestaurant.menuCardStyle || 'horizontal'}
                            restaurantId={displayRestaurant.id}
                            restaurantName={displayRestaurant.name}
                            canAddToCart={canAddToCart}
                            onAddToCartBlocked={handleAddToCartBlocked}
                            onFavoriteToggle={(action) => {
                              if (action === 'login') {
                                setShowLoginModal(true);
                              }
                            }}
                          onModalStateChange={handleModalStateChange}
                          />
                        ))
                      }
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <aside className="hidden lg:block">
            <div className="sticky top-24 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-base font-semibold text-gray-900">{t('customerMenu.cart')}</h3>
                <span className="text-xs text-gray-500">{effectiveCartItemCount} {t('customerMenu.itemCount')}</span>
              </div>

              <div className="rounded-xl bg-gray-50 px-3 py-2 border border-gray-200 mb-3">
                <div className="text-xs text-gray-500 mb-1">{t('customerMenu.orderTotal')}</div>
                <div className="text-lg font-bold text-gray-900">{effectiveCartTotal.toFixed(2)} {currencySymbol}</div>
              </div>

              {!isCartForCurrentRestaurant && cartItemCount > 0 && (
                <p className="text-xs text-amber-600 mb-3">
                  {t('customerMenu.otherRestaurantWarning')}
                </p>
              )}

              {orderMode !== 'dine_in' && minOrderAmount > 0 && (
                <p className={`text-xs mb-3 ${isBelowMinimum ? 'text-amber-600' : 'text-emerald-600'}`}>
                  {isBelowMinimum
                    ? t('customerMenu.minimumDelivery', { amount: minOrderAmount, currency: currencySymbol })
                    : t('customerMenu.minimumReached')}
                </p>
              )}

              <button
                onClick={handleDesktopCheckout}
                disabled={!effectiveCartItemCount || isBelowMinimum || !isCartForCurrentRestaurant}
                className={`w-full rounded-xl py-3 text-sm font-semibold transition-colors ${!effectiveCartItemCount || isBelowMinimum || !isCartForCurrentRestaurant
                  ? 'bg-gray-200 text-gray-400 cursor-not-allowed'
                  : 'bg-primary-600 text-white hover:bg-primary-700'
                  }`}
              >
                {needsFulfillmentChoice
                  ? t('customerMenu.chooseFulfillmentToContinue')
                  : t('customerMenu.checkout')}
              </button>
            </div>
          </aside>
        </div>

        {/* Cart */}
        <Cart
          restaurant={displayRestaurant}
          isDishModalOpen={isDishModalOpen}
          hideOnDesktop
          onRequestFulfillment={() => setShowFulfillmentModal(true)}
        />

        {showFulfillmentModal && (
          <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/50 px-0 sm:items-center sm:px-4">
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="fulfillment-dialog-title"
              className="w-full max-w-md rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-2xl"
            >
              <div className="mb-2 flex items-center justify-between">
                <h2 id="fulfillment-dialog-title" className="text-lg font-semibold text-gray-900">
                  {t('customerMenu.fulfillmentMethod')}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowFulfillmentModal(false)}
                  className="rounded-full p-2 text-gray-500 hover:bg-gray-100"
                  aria-label={t('customerMenu.close')}
                >
                  ×
                </button>
              </div>
              <p className="mb-4 text-sm text-gray-600">
                {t('customerMenu.chooseFulfillmentError')}
              </p>
              <div className="grid gap-2">
                {deliveryAvailable && (
                  <Button
                    type="button"
                    variant="primary"
                    size="lg"
                    className="w-full"
                    onClick={() => handleFulfillmentSelection('delivery')}
                  >
                    {t('customerMenu.delivery')}
                  </Button>
                )}
                <Button
                  type="button"
                  variant={deliveryAvailable ? 'secondary' : 'primary'}
                  size="lg"
                  className="w-full"
                  onClick={() => handleFulfillmentSelection('pickup')}
                >
                  {t('customerMenu.pickup')}
                </Button>
              </div>
            </div>
          </div>
        )}

        {showGuestMapModal && !isCustomerLoggedIn && isDeliveryMode && (
          <div className="fixed inset-0 z-[70] bg-black/40">
            <div className="absolute inset-x-0 bottom-0 h-[92dvh] w-full bg-white rounded-t-3xl shadow-2xl flex flex-col md:inset-0 md:m-auto md:h-[90vh] md:max-w-[560px] md:rounded-2xl">
              <div className="px-4 pt-2 pb-3 border-b border-gray-100">
                <div className="mx-auto mb-2 h-1.5 w-12 rounded-full bg-gray-200" />
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-semibold text-gray-900">{t('customerMenu.address')}</h3>
                  <button
                    onClick={() => setShowGuestMapModal(false)}
                    className="w-9 h-9 rounded-full border border-gray-200 text-gray-600 hover:bg-gray-50"
                    aria-label={t('customerMenu.close')}
                  >
                    ×
                  </button>
                </div>
              </div>

              <div className="px-4 py-3 space-y-3 overflow-y-auto flex-1">
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">{t('customerMenu.cityLabel')}</label>
                  <input
                    type="text"
                    value={guestAddressCity}
                    onChange={(e) => setGuestAddressCity(e.target.value)}
                    placeholder={displayRestaurant?.city || t('customerMenu.city')}
                    className="w-full px-3 py-2.5 border border-gray-300 rounded-xl text-sm"
                  />
                </div>
                <AddressAutocomplete
                  value={guestAddressInput}
                  onChange={(value) => {
                    setGuestAddressInput(value);
                  }}
                  onSelect={(suggestion) => {
                    setGuestAddressInput(suggestion.fullAddress || suggestion.title || '');
                    setGuestAddressCoords({
                      latitude: suggestion.latitude,
                      longitude: suggestion.longitude
                    });
                  }}
                  placeholder={t('customerMenu.streetHouse')}
                  className="w-full px-3 py-2.5 border border-gray-300 rounded-xl text-sm"
                  restaurant={displayRestaurant}
                  cityOverride={guestAddressCity}
                />

                <MapPicker
                  latitude={guestAddressCoords?.latitude ?? guestDeliveryLocation?.latitude}
                  longitude={guestAddressCoords?.longitude ?? guestDeliveryLocation?.longitude}
                  radius={0}
                  height="58dvh"
                  onChange={(latitude, longitude) => {
                    setGuestAddressCoords({ latitude, longitude });
                  }}
                />
              </div>

              <div className="p-4 border-t border-gray-100">
                <button
                  onClick={applyGuestMapLocation}
                  className="w-full rounded-xl py-3 bg-primary-600 text-white text-base font-semibold hover:bg-primary-700 transition-colors"
                >
                  {t('customerMenu.here')}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Fullscreen Search Overlay */}
        {isSearchOpen && (
          <div className="fixed inset-0 z-50 bg-white overflow-y-auto">
            <div className="w-full max-w-[480px] lg:max-w-[1100px] mx-auto min-h-screen flex flex-col">
              <div className="sticky top-0 z-10 bg-white border-b border-gray-200 px-4 pt-4 pb-3 shadow-sm">
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => {
                      setIsSearchOpen(false);
                      setSearchTerm('');
                    }}
                    className="p-2 -ml-2 rounded-full hover:bg-gray-100 transition"
                    aria-label={t('customerMenu.closeSearch')}
                  >
                    <svg className="w-6 h-6 text-gray-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <line x1="18" y1="6" x2="6" y2="18" />
                      <line x1="6" y1="6" x2="18" y2="18" />
                    </svg>
                  </button>
                  <div className="flex-1 flex items-center gap-3 rounded-2xl border border-gray-200 bg-gray-50 px-3 py-2">
                    <span className="text-gray-500">
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-4.35-4.35m0 0A7.5 7.5 0 104.5 4.5a7.5 7.5 0 0012.15 12.15z" />
                      </svg>
                    </span>
                    <input
                      ref={searchInputRef}
                      type="text"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder={t('customerMenu.searchPlaceholder')}
                      className="flex-1 bg-transparent text-sm text-gray-900 placeholder:text-gray-500 focus:outline-none"
                      autoFocus
                    />
                    {searchTerm && (
                      <button
                        onClick={() => setSearchTerm('')}
                        className="text-gray-400 hover:text-gray-600 transition"
                        aria-label={t('customerMenu.clearSearch')}
                      >
                        ✕
                      </button>
                    )}
                  </div>
                </div>
                {isSearching && (
                  <div className="mt-3 text-xs text-gray-500">
                    {t('customerMenu.foundDishes', { count: searchResults.length })}
                  </div>
                )}
              </div>

              <div className="flex-1 px-4 pb-6">
                {!isSearching && (
                  <div className="text-center text-gray-500 mt-12 text-sm">
                    {t('customerMenu.startTyping')}
                  </div>
                )}

                {isSearching && searchResults.length === 0 && (
                  <div className="text-center text-gray-500 mt-12 text-sm">
                    {t('customerMenu.searchNoResults')}
                  </div>
                )}

                {isSearching && searchResults.length > 0 && (
                  <div className={`${displayRestaurant.menuCardStyle === 'gallery' ? 'grid grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-3 items-stretch' : 'gap-4'} ${displayRestaurant.menuCardStyle === 'vertical'
                    ? 'grid grid-cols-1'
                    : displayRestaurant.menuCardStyle === 'grid'
                      ? 'grid grid-cols-2 lg:grid-cols-3'
                      : displayRestaurant.menuCardStyle === 'gallery'
                        ? 'grid grid-cols-2 lg:grid-cols-3'
                        : 'flex flex-col'
                    }`}>
                    {searchResults.map((dish) => (
                        <DishCard
                          key={dish.id}
                          dish={getDisplayDishForOrderMode(dish)}
                          currency={currencySymbol}
                          style={displayRestaurant.menuCardStyle || 'horizontal'}
                          restaurantId={displayRestaurant.id}
                          restaurantName={displayRestaurant.name}
                          canAddToCart={canAddToCart}
                          onAddToCartBlocked={handleAddToCartBlocked}
                          onFavoriteToggle={(action) => {
                            if (action === 'login') {
                              setShowLoginModal(true);
                            }
                          }}
                          onModalStateChange={handleModalStateChange}
                        />
                      ))
                    }
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default MenuPage;
