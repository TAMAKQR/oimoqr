import { useState, useEffect } from 'react';
import DishModal from './DishModal';
import { useCartStore } from '../store/cartStore';
import customerService from '../services/customerService';
import { cacheBustImage } from '../utils/imageCache';
import ImageWithLoader from './ImageWithLoader';
import { Button } from './ui/Button';
import { useTranslation } from 'react-i18next';

const allergenTranslationKeys = {
  gluten: 'allergenGluten',
  dairy: 'allergenDairy',
  nuts: 'allergenNuts',
  eggs: 'allergenEggs',
  fish: 'allergenFish',
  shellfish: 'allergenShellfish',
  soy: 'allergenSoy',
  sesame: 'allergenSesame'
};

const parseAllergens = (value) => {
  if (Array.isArray(value)) return value;
  if (!value) return [];

  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const DishCard = ({ dish, currency = '₽', style = 'horizontal', onFavoriteToggle, onModalStateChange, restaurantId, restaurantName, canAddToCart = true, onAddToCartBlocked }) => {
  const { t } = useTranslation();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [isFavorite, setIsFavorite] = useState(Boolean(dish?.isFavorite));
  const [favoriteLoading, setFavoriteLoading] = useState(false);
  const addItem = useCartStore((state) => state.addItem);
  const isOtherRestaurant = useCartStore((state) => state.isOtherRestaurant);
  const switchRestaurant = useCartStore((state) => state.switchRestaurant);
  const availabilityFlag = dish.available ?? dish.isAvailable;
  const isAvailable = availabilityFlag !== false; // По умолчанию true если поле отсутствует
  const hasModifiers = dish.modifiers && dish.modifiers.length > 0;

  const allergens = parseAllergens(dish.allergens);

  useEffect(() => {
    setIsFavorite(Boolean(dish?.isFavorite));
  }, [dish?.id, dish?.isFavorite]);

  // Уведомляем родительский компонент об изменении состояния модалки
  useEffect(() => {
    if (onModalStateChange) {
      onModalStateChange(isModalOpen);
    }
  }, [isModalOpen, onModalStateChange]);

  const toggleFavorite = async () => {
    if (!customerService.isAuthenticated()) {
      onFavoriteToggle?.('login');
      return;
    }

    setFavoriteLoading(true);
    try {
      if (isFavorite) {
        await customerService.removeFromFavorites(dish.id);
        setIsFavorite(false);
        onFavoriteToggle?.('removed');
      } else {
        await customerService.addToFavorites(dish.id);
        setIsFavorite(true);
        onFavoriteToggle?.('added');
      }
    } catch (error) {
      console.error('Error toggling favorite:', error);
    } finally {
      setFavoriteLoading(false);
    }
  };

  // Обработчик клика на кнопку "+"
  const handleAddClick = (e) => {
    e.stopPropagation(); // Предотвращаем открытие модального окна

    if (!isAvailable || isAdding) return;

    if (!canAddToCart) {
      onAddToCartBlocked?.();
      return;
    }

    const dishPrice = parseFloat(dish.price) || 0;

    // Проверяем, не из другого ли ресторана
    if (restaurantId && isOtherRestaurant(restaurantId)) {
      if (window.confirm(t('customerMenu.confirmSwitchRestaurant'))) {
        switchRestaurant(restaurantId, restaurantName);
      } else {
        return;
      }
    }

    // Если есть модификаторы ИЛИ цена блюда = 0 (обязательный выбор модификаторов) - открываем модальное окно
    if (hasModifiers || dishPrice === 0) {
      setIsModalOpen(true);
    } else {
      // Если нет модификаторов И цена > 0 - сразу добавляем в корзину с анимацией
      setIsAdding(true);
      addItem(dish, [], restaurantId, restaurantName);

      // Сбрасываем анимацию через 600ms (время вращения)
      setTimeout(() => {
        setIsAdding(false);
      }, 600);
    }
  };

  // Обработчик клика на карточку
  const handleCardClick = () => {
    setIsModalOpen(true);
  };

  const handleCardKeyDown = (event) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      handleCardClick();
    }
  };

  // Обработчик избранного
  const handleFavoriteClick = async (e) => {
    e.stopPropagation();

    toggleFavorite();
  };

  // Вычисляем отображаемую цену
  let displayPrice = parseFloat(dish.price) || 0;
  let pricePrefix = '';

  // Если цена 0 и есть модификаторы - берем минимальную цену среди всех опций
  if (displayPrice === 0 && hasModifiers) {
    let minPrice = Infinity;
    dish.modifiers.forEach(modifier => {
      if (modifier?.options && modifier.options.length > 0) {
        modifier.options.forEach(option => {
          const optionPrice = parseFloat(option.price) || 0;
          if (optionPrice > 0 && optionPrice < minPrice) {
            minPrice = optionPrice;
          }
        });
      }
    });
    if (minPrice !== Infinity) {
      displayPrice = minPrice;
      pricePrefix = t('customerMenu.priceFrom');
    }
  }

  const originalPrice = displayPrice;
  const discountedPrice = dish.discount
    ? originalPrice * (1 - dish.discount / 100)
    : originalPrice;

  // Горизонтальный стиль (фото слева)
  if (style === 'horizontal') {
    return (
      <>
        <div
          data-dish-id={dish.id}
          onClick={handleCardClick}
          onKeyDown={handleCardKeyDown}
          role="button"
          tabIndex={0}
          aria-label={`${t('customerMenu.openDish', { name: dish.name })}${isAvailable ? '' : `, ${t('customerMenu.temporaryUnavailable')}`}`}
          className="card relative cursor-pointer transition-all duration-200 hover:border-primary-200 hover:shadow-surface active:scale-98"
        >
          {/* Плашки в правом верхнем углу */}
          <div className="absolute top-2 right-2 z-10 flex flex-col gap-1 items-end">
            {/* Favorite button */}
            <button
              onClick={handleFavoriteClick}
              disabled={favoriteLoading}
              className="flex h-11 w-11 items-center justify-center rounded-full bg-white/95 shadow-md backdrop-blur-sm transition-colors hover:bg-white"
              title={isFavorite ? t('customerMenu.removeFavorite') : t('customerMenu.addFavorite')}
              aria-label={isFavorite ? t('customerMenu.removeFavorite') : t('customerMenu.addFavorite')}
              aria-pressed={isFavorite}
            >
              {favoriteLoading ? (
                <svg className="w-5 h-5 text-gray-400 animate-spin" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                </svg>
              ) : (
                <svg
                  className={`w-5 h-5 transition-colors ${isFavorite ? 'text-red-500 fill-current' : 'text-gray-400'}`}
                  fill={isFavorite ? 'currentColor' : 'none'}
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
                </svg>
              )}
            </button>

            {dish.badge && (
              <span className="px-3 py-1 bg-gradient-to-br from-orange-400 to-red-500 text-white text-xs font-bold rounded-full shadow-lg">
                {dish.badge}
              </span>
            )}
            {!isAvailable && (
              <span className="px-3 py-1 bg-red-500 text-white text-xs font-bold rounded-full shadow-lg">
                {t('customerMenu.noAvailable')}
              </span>
            )}
            {dish.discount && isAvailable && (
              <span className="px-3 py-1 bg-red-500 text-white text-xs font-bold rounded-full shadow-lg">
                -{dish.discount}%
              </span>
            )}
          </div>

          <div className="flex gap-3 sm:gap-4">
            {/* Фото слева */}
            <div className="relative w-20 h-20 sm:w-28 sm:h-28 flex-shrink-0">
              {dish.image ? (
                <ImageWithLoader
                  src={cacheBustImage(dish.image, { width: 640, quality: 'auto:good' })}
                  alt={dish.name}
                  loading="lazy"
                  className={`w-full h-full object-cover rounded-lg ${!isAvailable ? 'grayscale' : ''}`}
                />
              ) : (
                <div className={`w-full h-full rounded-lg bg-gradient-to-br from-primary-50 to-primary-100 flex items-center justify-center ${!isAvailable ? 'grayscale' : ''}`}>
                  <span className="text-3xl sm:text-4xl font-bold text-primary-200 select-none">Q</span>
                </div>
              )}
            </div>

            {/* Информация справа */}
            <div className="flex-1 flex flex-col justify-between min-w-0">
              <div>
                <h3 className="text-base sm:text-lg font-semibold mb-1 line-clamp-2 break-words">{dish.name}</h3>
                {dish.description && (
                  <p className="text-gray-600 text-xs sm:text-sm mb-2 line-clamp-2 break-words">
                    {dish.description}
                  </p>
                )}

                {/* Аллергены */}
                {allergens.length > 0 && (
                  <div className="flex flex-wrap gap-1 mb-2">
                    {allergens.map((allergen) => (
                      <span
                        key={allergen}
                        className="inline-flex items-center gap-1 px-2 py-0.5 bg-orange-100 text-orange-800 text-xs rounded-full"
                        title={t(`customerMenu.${allergenTranslationKeys[allergen]}`)}
                      >
                        {t(`customerMenu.${allergenTranslationKeys[allergen]}`)}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-row justify-between items-center gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  {dish.discount ? (
                    <>
                      <span className="text-sm text-gray-400 line-through">
                        {pricePrefix}{originalPrice.toFixed(2)} {currency}
                      </span>
                      <span className="text-lg sm:text-xl font-bold text-red-600 whitespace-nowrap">
                        {pricePrefix}{discountedPrice.toFixed(2)} {currency}
                      </span>
                    </>
                  ) : (
                    <span className="text-lg sm:text-xl font-bold text-primary-600 whitespace-nowrap">
                      {pricePrefix}{originalPrice.toFixed(2)} {currency}
                    </span>
                  )}
                </div>
                {isAvailable ? (
                  <button
                    onClick={handleAddClick}
                    className={`w-10 h-10 sm:w-12 sm:h-12 flex-shrink-0 flex items-center justify-center bg-primary-600 hover:bg-primary-700 text-white rounded-full text-2xl font-light transition-all shadow-md active:scale-95 ${isAdding ? 'animate-spin-once' : ''
                      }`}
                    aria-label={t('customerMenu.addToCart')}
                  >
                    +
                  </button>
                ) : (
                  <button
                    disabled
                    className="w-10 h-10 sm:w-12 sm:h-12 flex-shrink-0 flex items-center justify-center bg-gray-300 text-gray-500 rounded-full text-2xl font-light cursor-not-allowed"
                    aria-label={t('customerMenu.unavailable')}
                  >
                    ×
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        <DishModal
          dish={dish}
          currency={currency}
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          isFavorite={isFavorite}
          onToggleFavorite={toggleFavorite}
          favoriteLoading={favoriteLoading}
          restaurantId={restaurantId}
          restaurantName={restaurantName}
          canAddToCart={canAddToCart}
          onAddToCartBlocked={onAddToCartBlocked}
        />
      </>
    );
  }

  // Вертикальный стиль (фото сверху)
  if (style === 'vertical') {
    return (
      <>
        <div
          data-dish-id={dish.id}
          onClick={handleCardClick}
          onKeyDown={handleCardKeyDown}
          role="button"
          tabIndex={0}
          aria-label={`${t('customerMenu.openDish', { name: dish.name })}${isAvailable ? '' : `, ${t('customerMenu.temporaryUnavailable')}`}`}
          className="flex h-full cursor-pointer flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white transition-all duration-200 hover:border-primary-200 hover:shadow-surface active:scale-98"
        >
          <div className="relative w-full aspect-[4/3]">
            {dish.image ? (
              <ImageWithLoader
                src={cacheBustImage(dish.image, { width: 640, quality: 'auto:good' })}
                alt={dish.name}
                loading="lazy"
                className={`w-full h-full object-cover ${!isAvailable ? 'grayscale' : ''}`}
              />
            ) : (
              <div className={`w-full h-full bg-gradient-to-br from-primary-50 via-white to-primary-100 flex items-center justify-center ${!isAvailable ? 'grayscale' : ''}`}>
                <span className="text-5xl font-bold text-primary-200 select-none">Q</span>
              </div>
            )}
            {/* Плашки в правом верхнем углу */}
            <div className="absolute top-2 right-2 z-10 flex flex-col gap-1 items-end">
              {dish.badge && (
                <span className="px-3 py-1 bg-gradient-to-br from-orange-400 to-red-500 text-white text-xs font-bold rounded-full shadow-lg">
                  {dish.badge}
                </span>
              )}
              {!isAvailable && (
                <span className="px-3 py-1 bg-red-500 text-white text-xs font-bold rounded-full shadow-lg">
                  {t('customerMenu.noAvailable')}
                </span>
              )}
              {dish.discount && isAvailable && (
                <span className="px-3 py-1 bg-red-500 text-white text-xs font-bold rounded-full shadow-lg">
                  -{dish.discount}%
                </span>
              )}
            </div>
          </div>

          <div className="p-4 sm:p-6 flex flex-col h-full">
            <div className="flex-1">
              <h3 className="text-base sm:text-lg font-semibold mb-2 break-words">{dish.name}</h3>
              {dish.description && (
                <p className="text-gray-600 text-xs sm:text-sm mb-3 line-clamp-2 break-words">
                  {dish.description}
                </p>
              )}

              {/* Аллергены */}
              {allergens.length > 0 && (
                <div className="flex flex-wrap gap-1 mb-3">
                  {allergens.map((allergen) => (
                    <span
                      key={allergen}
                      className="inline-flex items-center gap-1 px-2 py-0.5 bg-orange-100 text-orange-800 text-xs rounded-full"
                      title={t(`customerMenu.${allergenTranslationKeys[allergen]}`)}
                    >
                      {t(`customerMenu.${allergenTranslationKeys[allergen]}`)}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-row justify-between items-center gap-2 mt-auto">
              <div className="flex items-center gap-2 flex-wrap">
                {dish.discount ? (
                  <>
                    <span className="text-sm text-gray-400 line-through">
                      {pricePrefix}{originalPrice.toFixed(2)} {currency}
                    </span>
                    <span className="text-lg font-bold text-red-600">
                      {pricePrefix}{discountedPrice.toFixed(2)} {currency}
                    </span>
                  </>
                ) : (
                  <span className="text-lg sm:text-xl font-bold text-primary-600 whitespace-nowrap">
                    {pricePrefix}{originalPrice.toFixed(2)} {currency}
                  </span>
                )}
              </div>
              {isAvailable ? (
                <button
                  onClick={handleAddClick}
                  className={`w-10 h-10 sm:w-12 sm:h-12 flex-shrink-0 flex items-center justify-center bg-primary-600 hover:bg-primary-700 text-white rounded-full text-2xl font-light transition-all shadow-md active:scale-95 ${isAdding ? 'animate-spin-once' : ''
                    }`}
                  aria-label={t('customerMenu.addToCart')}
                >
                  +
                </button>
              ) : (
                <button
                  disabled
                  className="w-10 h-10 sm:w-12 sm:h-12 flex-shrink-0 flex items-center justify-center bg-gray-300 text-gray-500 rounded-full text-2xl font-light cursor-not-allowed"
                  aria-label={t('customerMenu.unavailable')}
                >
                  ✕
                </button>
              )}
            </div>
          </div>
        </div>

        <DishModal
          dish={dish}
          currency={currency}
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          isFavorite={isFavorite}
          onToggleFavorite={toggleFavorite}
          favoriteLoading={favoriteLoading}
          restaurantId={restaurantId}
          restaurantName={restaurantName}
          canAddToCart={canAddToCart}
          onAddToCartBlocked={onAddToCartBlocked}
        />
      </>
    );
  }

  // Галерея 2 колонки (минимальные отступы, акцент на фото)
  if (style === 'gallery') {
    return (
      <>
        <div
          onClick={handleCardClick}
          onKeyDown={handleCardKeyDown}
          role="button"
          tabIndex={0}
          aria-label={`${t('customerMenu.openDish', { name: dish.name })}${isAvailable ? '' : `, ${t('customerMenu.temporaryUnavailable')}`}`}
          className="flex h-full min-h-[320px] cursor-pointer flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm transition-all duration-200 hover:border-primary-200 hover:shadow-surface active:scale-98 sm:min-h-[360px]"
        >
          {dish.image ? (
            <div className="relative w-full aspect-[3/4]">
              <ImageWithLoader
                src={cacheBustImage(dish.image, { width: 640, quality: 'auto:good' })}
                alt={dish.name}
                loading="lazy"
                className={`w-full h-full object-cover ${!isAvailable ? 'grayscale' : ''}`}
              />

              {/* Favorite + badge */}
              <div className="absolute top-2 left-2 flex flex-col gap-1">
                {dish.badge && (
                  <span className="px-2 py-0.5 bg-orange-500 text-white text-[11px] font-semibold rounded-full shadow">
                    {dish.badge}
                  </span>
                )}
                {dish.discount && isAvailable && (
                  <span className="px-2 py-0.5 bg-green-500 text-white text-[11px] font-semibold rounded-full shadow">
                    -{dish.discount}%
                  </span>
                )}
                {!isAvailable && (
                  <span className="px-2 py-0.5 bg-red-500 text-white text-[11px] font-semibold rounded-full shadow">
                    {t('customerMenu.noAvailable')}
                  </span>
                )}
              </div>

              <button
                onClick={handleFavoriteClick}
                disabled={favoriteLoading}
                className="absolute right-2 top-2 flex h-11 w-11 items-center justify-center rounded-full bg-white/95 shadow-md backdrop-blur-sm transition hover:bg-white"
                aria-label={isFavorite ? t('customerMenu.removeFavorite') : t('customerMenu.addFavorite')}
                aria-pressed={isFavorite}
              >
                {favoriteLoading ? (
                  <svg className="w-4 h-4 text-gray-400 animate-spin" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                  </svg>
                ) : (
                  <svg
                    className={`w-4 h-4 transition-colors ${isFavorite ? 'text-red-500 fill-current' : 'text-gray-400'}`}
                    fill={isFavorite ? 'currentColor' : 'none'}
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
                  </svg>
                )}
              </button>
            </div>
          ) : (
            <div className={`relative w-full aspect-[3/4] bg-gradient-to-br from-primary-50 via-white to-primary-100 flex items-center justify-center ${!isAvailable ? 'grayscale' : ''}`}>
              <span className="text-6xl font-bold text-primary-200 select-none">Q</span>
            </div>
          )}

          <div className="p-3 flex flex-col flex-1 gap-2">
            <div className="flex-1">
              <h3 className="font-semibold text-sm leading-snug line-clamp-2">{dish.name}</h3>
              {dish.description && (
                <p className="text-xs text-gray-600 line-clamp-2 mt-1">{dish.description}</p>
              )}

              {allergens.length > 0 && (
                <div className="flex flex-wrap gap-1 mt-1">
                  {allergens.slice(0, 4).map((allergen) => (
                    <span key={allergen} className="rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-800" title={t(`customerMenu.${allergenTranslationKeys[allergen]}`)}>
                      {t(`customerMenu.${allergenTranslationKeys[allergen]}`)}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between">
              <div className="flex flex-col leading-tight">
                {dish.discount && isAvailable ? (
                  <>
                    <span className="text-[11px] text-gray-400 line-through">
                      {pricePrefix}{originalPrice.toFixed(2)}
                    </span>
                    <span className="text-sm font-bold text-red-600">
                      {pricePrefix}{discountedPrice.toFixed(2)} {currency}
                    </span>
                  </>
                ) : (
                  <span className="text-sm font-bold text-primary-600">
                    {pricePrefix}{originalPrice.toFixed(2)} {currency}
                  </span>
                )}
              </div>

              {isAvailable ? (
                <button
                  onClick={handleAddClick}
                  className={`flex h-11 w-11 items-center justify-center rounded-full bg-primary-600 text-xl font-light text-white shadow-md transition-all hover:bg-primary-700 active:scale-95 ${isAdding ? 'animate-spin-once' : ''}`}
                  aria-label={t('customerMenu.addToCart')}
                >
                  +
                </button>
              ) : (
                <button
                  disabled
                  className="flex h-11 w-11 cursor-not-allowed items-center justify-center rounded-full bg-gray-200 text-xl text-gray-500"
                  aria-label={t('customerMenu.temporaryUnavailable')}
                >
                  ×
                </button>
              )}
            </div>
          </div>
        </div>

        <DishModal
          dish={dish}
          currency={currency}
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          isFavorite={isFavorite}
          onToggleFavorite={toggleFavorite}
          favoriteLoading={favoriteLoading}
          restaurantId={restaurantId}
          restaurantName={restaurantName}
          canAddToCart={canAddToCart}
          onAddToCartBlocked={onAddToCartBlocked}
        />
      </>
    );
  }

  // Стиль сетки 2 колонки (компактный)
  return (
    <>
      <div
        onClick={handleCardClick}
        onKeyDown={handleCardKeyDown}
        role="button"
        tabIndex={0}
        aria-label={`${t('customerMenu.openDish', { name: dish.name })}${isAvailable ? '' : `, ${t('customerMenu.temporaryUnavailable')}`}`}
        className="flex h-full cursor-pointer flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white transition-all duration-200 hover:border-primary-200 hover:shadow-surface active:scale-98"
      >
        {/* Image */}
        {dish.image ? (
          <div className="relative aspect-square">
            <ImageWithLoader
              src={cacheBustImage(dish.image, { width: 640, quality: 'auto:good' })}
              alt={dish.name}
              loading="lazy"
              className="w-full h-full object-cover"
            />

            {/* Badges overlay */}
            <div className="absolute top-1 left-1 flex flex-col gap-1">
              {dish.badge && (
                <span className="px-2 py-0.5 bg-gradient-to-br from-orange-400 to-red-500 text-white text-[10px] font-bold rounded shadow-lg">
                  {dish.badge}
                </span>
              )}
              {!isAvailable && (
                <span className="px-2 py-0.5 bg-red-500 text-white text-[10px] font-bold rounded shadow-lg">
                  {t('customerMenu.noAvailable')}
                </span>
              )}
              {dish.discount && isAvailable && (
                <span className="px-2 py-0.5 bg-green-500 text-white text-[10px] font-bold rounded shadow-lg">
                  -{dish.discount}%
                </span>
              )}
            </div>

            {/* Favorite button */}
            <button
              onClick={handleFavoriteClick}
              disabled={favoriteLoading}
              className="absolute right-1 top-1 flex h-11 w-11 items-center justify-center rounded-full bg-white/95 shadow-md backdrop-blur-sm transition-colors hover:bg-white"
              aria-label={isFavorite ? t('customerMenu.removeFavorite') : t('customerMenu.addFavorite')}
              aria-pressed={isFavorite}
            >
              {favoriteLoading ? (
                <svg className="w-4 h-4 text-gray-400 animate-spin" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                </svg>
              ) : (
                <svg
                  className={`w-4 h-4 transition-colors ${isFavorite ? 'text-red-500 fill-current' : 'text-gray-400'}`}
                  fill={isFavorite ? 'currentColor' : 'none'}
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
                </svg>
              )}
            </button>
          </div>
        ) : (
          <div className={`relative aspect-square bg-gradient-to-br from-primary-50 via-white to-primary-100 flex items-center justify-center ${!isAvailable ? 'grayscale' : ''}`}>
            <span className="text-4xl font-bold text-primary-200 select-none">Q</span>
          </div>
        )}

        {/* Content */}
        <div className="p-2 flex flex-col flex-1">
          <div className="flex-1">
            <h3 className="font-semibold text-sm line-clamp-2 mb-1">{dish.name}</h3>

            {dish.description && (
              <p className="text-xs text-gray-600 line-clamp-2 mb-2">{dish.description}</p>
            )}

            {/* Allergens */}
            {allergens.length > 0 && (
              <div className="flex flex-wrap gap-1 mb-2">
                {allergens.map((allergen) => (
                  <span
                    key={allergen}
                    className="rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-800"
                    title={t(`customerMenu.${allergenTranslationKeys[allergen]}`)}
                  >
                    {t(`customerMenu.${allergenTranslationKeys[allergen]}`)}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Price and Add Button */}
          <div className="flex items-center justify-between mt-auto">
            <div className="flex flex-col">
              {dish.discount && isAvailable ? (
                <>
                  <span className="text-[10px] text-gray-400 line-through">
                    {pricePrefix}{originalPrice.toFixed(2)}
                  </span>
                  <span className="text-sm font-bold text-red-600">
                    {pricePrefix}{discountedPrice.toFixed(2)} {currency}
                  </span>
                </>
              ) : (
                <span className="text-sm font-bold text-primary-600">
                  {pricePrefix}{originalPrice.toFixed(2)} {currency}
                </span>
              )}
            </div>

            {isAvailable ? (
              <button
                onClick={handleAddClick}
                className={`flex h-11 w-11 items-center justify-center rounded-full bg-primary-600 text-lg font-light text-white shadow-md transition-all hover:bg-primary-700 active:scale-95 ${isAdding ? 'animate-spin-once' : ''}`}
                aria-label={t('customerMenu.addToCart')}
              >
                +
              </button>
            ) : (
              <button
                disabled
                className="flex h-11 w-11 cursor-not-allowed items-center justify-center rounded-full bg-gray-200 text-lg text-gray-500"
                aria-label={t('customerMenu.temporaryUnavailable')}
              >
                ×
              </button>
            )}
          </div>
        </div>
      </div>

      <DishModal
        dish={dish}
        currency={currency}
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        isFavorite={isFavorite}
        onToggleFavorite={toggleFavorite}
        favoriteLoading={favoriteLoading}
        restaurantId={restaurantId}
        restaurantName={restaurantName}
        canAddToCart={canAddToCart}
        onAddToCartBlocked={onAddToCartBlocked}
      />
    </>
  );
};

export default DishCard;
