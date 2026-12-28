import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import toast from 'react-hot-toast';
import DashboardLayout from '../components/DashboardLayout';
import { useUserData } from '../hooks/useUserData';
import { useSelectedRestaurant } from '../hooks/useSelectedRestaurant';
import { CUSTOMER_MENU_PHRASES } from '../i18n/customerMenuPhraseCatalog';
import { restaurantService } from '../services/restaurantService';

const API_URL = import.meta.env.VITE_API_URL || '/api';

const AVAILABLE_LANGUAGES = [
  { code: 'ru', name: '🇷🇺 Русский', label: 'Russian' },
  { code: 'en', name: '🇬🇧 English', label: 'English' },
  { code: 'kg', name: '🇰🇬 Kyrgyz', label: 'Kyrgyz' },
  { code: 'tr', name: '🇹🇷 Türkçe', label: 'Turkish' }
];

const LanguageSettingsPage = () => {
  const navigate = useNavigate();
  const { token } = useAuthStore();
  const { userData, loading: userLoading } = useUserData();
  const { selectedRestaurantId, setSelectedRestaurantId } = useSelectedRestaurant(userData);
  const [restaurantLanguages, setRestaurantLanguages] = useState([]);
  const [defaultLanguage, setDefaultLanguage] = useState('ru');
  const [uiTranslations, setUiTranslations] = useState({});
  const [selectedUiLanguage, setSelectedUiLanguage] = useState('en');
  const [savingUiTranslations, setSavingUiTranslations] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [draggedLang, setDraggedLang] = useState(null);
  const [dishes, setDishes] = useState([]);
  const [selectedDish, setSelectedDish] = useState(null);
  const [translations, setTranslations] = useState([]);
  const [editingTranslation, setEditingTranslation] = useState(null);
  const [categories, setCategories] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState(null);
  const [categoryTranslations, setCategoryTranslations] = useState([]);
  const [activeTab, setActiveTab] = useState('languages');
  const [translationType, setTranslationType] = useState('dishes'); // 'dishes' or 'categories'
  const [isLanguageInherited, setIsLanguageInherited] = useState(false);
  const [languageManagementRestaurantId, setLanguageManagementRestaurantId] = useState(null);

  // Load languages when restaurant selected
  useEffect(() => {
    if (selectedRestaurantId) {
      setLoading(true);
      loadLanguages();
      loadUiTranslations();
      loadDishes();
      loadCategories();
    }
  }, [selectedRestaurantId]);

  useEffect(() => {
    if (selectedDish && selectedRestaurantId) {
      loadTranslations();
    }
  }, [selectedDish, selectedRestaurantId]);

  useEffect(() => {
    if (selectedCategory && selectedRestaurantId) {
      loadCategoryTranslations();
    }
  }, [selectedCategory, selectedRestaurantId]);

  useEffect(() => {
    const editableLanguages = restaurantLanguages.filter(lang => lang.languageCode !== 'ru');
    if (editableLanguages.length && !editableLanguages.some(lang => lang.languageCode === selectedUiLanguage)) {
      setSelectedUiLanguage(editableLanguages[0].languageCode);
    }
  }, [restaurantLanguages, selectedUiLanguage]);

  const loadLanguages = async () => {
    try {
      const response = await fetch(`${API_URL}/languages/restaurants/${selectedRestaurantId}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });

      if (!response.ok) {
        throw new Error(`Failed to load languages: ${response.status}`);
      }

      const data = await response.json();

      // Handle new response format with languages and defaultLanguage
      if (data.languages && Array.isArray(data.languages)) {
        setRestaurantLanguages(data.languages);
        setDefaultLanguage(data.defaultLanguage || 'ru');
        setIsLanguageInherited(Boolean(data.isInherited));
        setLanguageManagementRestaurantId(data.managementRestaurantId || selectedRestaurantId);
      } else {
        // Fallback for old format
        setRestaurantLanguages(Array.isArray(data) ? data : []);
        setIsLanguageInherited(false);
        setLanguageManagementRestaurantId(selectedRestaurantId);
      }
    } catch (err) {
      console.error('Error loading languages:', err);
      setRestaurantLanguages([]);
      setIsLanguageInherited(false);
      setLanguageManagementRestaurantId(null);
      if (err.message.includes('401')) {
        toast.error('Сессия истекла. Пожалуйста, войдите снова.');
        navigate('/login');
      }
    } finally {
      setLoading(false);
    }
  };

  const loadUiTranslations = async () => {
    try {
      const response = await fetch(
        `${API_URL}/languages/restaurants/${selectedRestaurantId}/ui-translations`,
        { headers: { 'Authorization': `Bearer ${token}` } }
      );

      if (!response.ok) {
        throw new Error(`Failed to load interface translations: ${response.status}`);
      }

      const data = await response.json();
      setUiTranslations(data.uiTranslations && typeof data.uiTranslations === 'object'
        ? data.uiTranslations
        : {});
    } catch (error) {
      console.error('Error loading interface translations:', error);
      setUiTranslations({});
      toast.error('Не удалось загрузить переводы интерфейса');
    }
  };

  const saveUiTranslations = async () => {
    setSavingUiTranslations(true);
    try {
      const response = await fetch(
        `${API_URL}/languages/restaurants/${selectedRestaurantId}/ui-translations`,
        {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({ uiTranslations })
        }
      );

      if (!response.ok) {
        throw new Error(`Failed to save interface translations: ${response.status}`);
      }

      const data = await response.json();
      setUiTranslations(data.uiTranslations || {});
      restaurantService.clearMenuCache();
      toast.success('Переводы интерфейса сохранены');
    } catch (error) {
      console.error('Error saving interface translations:', error);
      toast.error('Не удалось сохранить переводы интерфейса');
    } finally {
      setSavingUiTranslations(false);
    }
  };

  const updateUiTranslation = (phraseKey, translation) => {
    setUiTranslations((current) => {
      const languageTranslations = { ...(current[selectedUiLanguage] || {}) };
      if (translation.trim()) {
        languageTranslations[phraseKey] = translation;
      } else {
        delete languageTranslations[phraseKey];
      }

      return { ...current, [selectedUiLanguage]: languageTranslations };
    });
  };

  const loadDishes = async () => {
    try {
      const response = await fetch(`${API_URL}/restaurants/${selectedRestaurantId}/dishes`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });

      if (!response.ok) {
        throw new Error(`Failed to load dishes: ${response.status}`);
      }

      const data = await response.json();
      setDishes(Array.isArray(data) ? data : []);
    } catch (err) { // eslint-disable-line no-unused-vars
      setDishes([]);
    }
  };

  const loadCategories = async () => {
    try {
      const response = await fetch(
        `${API_URL}/restaurants/${selectedRestaurantId}/categories-list`,
        { headers: { 'Authorization': `Bearer ${token}` } }
      );

      if (!response.ok) {
        if (response.status === 401) {
          navigate('/login');
          return;
        }
        throw new Error('Failed to load categories');
      }

      const data = await response.json();
      setCategories(Array.isArray(data) ? data : []);
    } catch (err) { // eslint-disable-line no-unused-vars
      setCategories([]);
    }
  };

  const loadTranslations = async () => {
    try {
      const response = await fetch(
        `${API_URL}/languages/restaurants/${selectedRestaurantId}/dishes/${selectedDish}/translations`,
        { headers: { 'Authorization': `Bearer ${token}` } }
      );
      const data = await response.json();
      setTranslations(data || []);
    } catch (err) { // eslint-disable-line no-unused-vars
      // Error is not critical, just means no translations
    }
  };

  const loadCategoryTranslations = async () => {
    try {
      const response = await fetch(
        `${API_URL}/languages/restaurants/${selectedRestaurantId}/categories/${selectedCategory}/translations`,
        { headers: { 'Authorization': `Bearer ${token}` } }
      );
      const data = await response.json();
      setCategoryTranslations(data || []);
    } catch (err) { // eslint-disable-line no-unused-vars
      // Error is not critical, just means no translations
    }
  };

  const toggleLanguage = (code) => {
    const existing = restaurantLanguages.find(l => l.languageCode === code);
    if (existing) {
      setRestaurantLanguages(restaurantLanguages.filter(l => l.languageCode !== code));
    } else {
      setRestaurantLanguages([
        ...restaurantLanguages,
        { languageCode: code, isEnabled: true, order: restaurantLanguages.length }
      ]);
    }
  };

  const handleDragStart = (lang) => {
    setDraggedLang(lang);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
  };

  const handleDrop = (targetLang) => {
    if (!draggedLang || draggedLang.languageCode === targetLang.languageCode) return;

    const draggedIdx = restaurantLanguages.findIndex(l => l.languageCode === draggedLang.languageCode);
    const targetIdx = restaurantLanguages.findIndex(l => l.languageCode === targetLang.languageCode);

    const newLanguages = [...restaurantLanguages];
    [newLanguages[draggedIdx], newLanguages[targetIdx]] = [newLanguages[targetIdx], newLanguages[draggedIdx]];

    setRestaurantLanguages(newLanguages.map((lang, i) => ({ ...lang, order: i })));
    setDraggedLang(null);
  };

  const saveLanguages = async () => {
    setSaving(true);
    try {
      const response = await fetch(`${API_URL}/languages/restaurants/${selectedRestaurantId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          languages: restaurantLanguages,
          defaultLanguage: defaultLanguage
        })
      });

      if (!response.ok) throw new Error('Failed to save languages');
      toast.success('Языки сохранены успешно!');
      loadLanguages();
    } catch (err) {
      toast.error('Ошибка при сохранении языков');
      console.error(err);
    } finally {
      setSaving(false);
    }
  };

  const saveTranslation = async (translation) => {
    try {
      const response = await fetch(
        `${API_URL}/languages/restaurants/${selectedRestaurantId}/dishes/${selectedDish}/translations`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify(translation)
        }
      );

      if (!response.ok) throw new Error('Failed to save translation');
      toast.success('Перевод сохранен!');
      setEditingTranslation(null);
      loadTranslations();
    } catch (err) {
      toast.error('Ошибка при сохранении перевода');
      console.error(err);
    }
  };

  const saveCategoryTranslation = async (translation) => {
    try {
      const response = await fetch(
        `${API_URL}/languages/restaurants/${selectedRestaurantId}/categories/${selectedCategory}/translations`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify(translation)
        }
      );

      if (!response.ok) throw new Error('Failed to save category translation');
      toast.success('Перевод категории сохранен!');
      setEditingTranslation(null);
      loadCategoryTranslations();
    } catch (err) {
      toast.error('Ошибка при сохранении перевода категории');
      console.error(err);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-xl">Загрузка...</div>
      </div>
    );
  }

  const allRestaurants = [
    ...(userData?.restaurants || []),
    ...(userData?.restaurantStaff?.map(s => s.restaurant) || [])
  ];

  const languageManagementRestaurant = allRestaurants.find(r => r.id === languageManagementRestaurantId);
  const editableUiLanguages = restaurantLanguages.filter(lang => lang.languageCode !== 'ru');

  if (!userData || allRestaurants.length === 0) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <p className="text-xl text-gray-600 mb-4">У вас нет ресторанов</p>
          <button onClick={() => navigate('/dashboard')} className="px-4 py-2.5 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors text-sm font-medium">
            На главную
          </button>
        </div>
      </div>
    );
  }

  return (
    <DashboardLayout userData={userData} selectedRestaurantId={selectedRestaurantId}>
      <div className="max-w-4xl mx-auto">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-gray-900">Управление языками</h1>
          <p className="text-gray-500 text-sm mt-1">Настройте языки и переводы для меню</p>
        </div>

        {allRestaurants.length > 1 && (
          <div className="mb-6">
            <label className="block text-sm font-medium text-gray-700 mb-2">Выберите ресторан</label>
            <select
              value={selectedRestaurantId || ''}
              onChange={(e) => setSelectedRestaurantId(e.target.value)}
              className="input w-full"
            >
              <option value="">Выберите ресторан</option>
              {allRestaurants.map(r => (
                <option key={r.id} value={r.id}>{r.name}</option>
              ))}
            </select>
          </div>
        )}

        {selectedRestaurantId && (
          <div>
            {isLanguageInherited && (
              <div className="mb-6 rounded-lg border border-amber-200 bg-amber-50 p-4 text-amber-800 text-sm">
                Языки и переводы интерфейса для этого филиала наследуются от главного ресторана
                {languageManagementRestaurant ? ` «${languageManagementRestaurant.name}»` : ''}. Изменения доступны только в главном ресторане.
              </div>
            )}

            <div className="tabs flex gap-4 mb-6 border-b">
              <button
                onClick={() => setActiveTab('languages')}
                className={`px-4 py-2 font-medium ${activeTab === 'languages'
                  ? 'border-b-2 border-primary-600 text-primary-600'
                  : 'text-gray-600 hover:text-gray-900'
                  }`}
              >
                Языки ресторана
              </button>
              <button
                onClick={() => setActiveTab('translations')}
                className={`px-4 py-2 font-medium ${activeTab === 'translations'
                  ? 'border-b-2 border-primary-600 text-primary-600'
                  : 'text-gray-600 hover:text-gray-900'
                  }`}
              >
                Переводы
              </button>
              <button
                onClick={() => setActiveTab('interface')}
                className={`px-4 py-2 font-medium ${activeTab === 'interface'
                  ? 'border-b-2 border-primary-600 text-primary-600'
                  : 'text-gray-600 hover:text-gray-900'
                  }`}
              >
                Интерфейс меню
              </button>
            </div>

            {/* Languages Tab */}
            {activeTab === 'languages' && (
              <div className="space-y-6">
                <div className="bg-white rounded-xl border border-gray-100 p-5">
                  <h2 className="text-xl font-bold mb-4">Доступные языки</h2>
                  <div className="space-y-3">
                    {AVAILABLE_LANGUAGES.map(lang => (
                      <label key={lang.code} className="flex items-center gap-3 p-3 border rounded hover:bg-gray-50 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={restaurantLanguages.some(l => l.languageCode === lang.code)}
                          onChange={() => toggleLanguage(lang.code)}
                          className="w-5 h-5 rounded border-gray-300"
                          disabled={isLanguageInherited}
                        />
                        <span className="text-lg">{lang.name}</span>
                        <span className="text-gray-500 ml-auto">{lang.label}</span>
                      </label>
                    ))}
                  </div>
                </div>

                {restaurantLanguages.length > 0 && (
                  <>
                    <div className="bg-white rounded-xl border border-gray-100 p-5">
                      <h2 className="text-xl font-bold mb-4">Порядок языков (перетаскивайте для переупорядочения)</h2>
                      <div className="space-y-2">
                        {restaurantLanguages.map(lang => {
                          const langInfo = AVAILABLE_LANGUAGES.find(l => l.code === lang.languageCode);
                          return (
                            <div
                              key={lang.languageCode}
                              draggable={!isLanguageInherited}
                              onDragStart={() => handleDragStart(lang)}
                              onDragOver={handleDragOver}
                              onDrop={() => handleDrop(lang)}
                              className={`p-3 bg-white border rounded flex items-center gap-3 ${isLanguageInherited ? 'cursor-not-allowed opacity-70' : 'cursor-move hover:bg-gray-50'}`}
                            >
                              <span className="text-lg">⋮⋮</span>
                              <span className="text-lg">{langInfo?.name}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="bg-white rounded-xl border border-gray-100 p-5">
                      <h2 className="text-xl font-bold mb-4">Язык по умолчанию в QR меню</h2>
                      <p className="text-gray-600 mb-4">Выберите язык, который будет отображаться при первом открытии меню</p>
                      <select
                        value={defaultLanguage}
                        onChange={(e) => setDefaultLanguage(e.target.value)}
                        className="input w-full"
                        disabled={isLanguageInherited}
                      >
                        {AVAILABLE_LANGUAGES.map(lang => (
                          <option key={lang.code} value={lang.code}>
                            {lang.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </>
                )}

                <button
                  onClick={saveLanguages}
                  disabled={saving || isLanguageInherited}
                  className="w-full px-4 py-2.5 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-60 disabled:cursor-not-allowed transition-colors text-sm font-medium"
                >
                  {saving ? 'Сохранение...' : 'Сохранить языки'}
                </button>
              </div>
            )}

            {/* Translations Tab */}
            {activeTab === 'translations' && (
              <div className="space-y-6">
                <div className="flex gap-2 mb-4">
                  <button
                    onClick={() => {
                      setTranslationType('dishes');
                      setSelectedDish(null);
                      setEditingTranslation(null);
                    }}
                    className={`px-4 py-2 rounded ${translationType === 'dishes'
                      ? 'bg-primary-600 text-white'
                      : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
                      }`}
                  >
                    Блюда
                  </button>
                  <button
                    onClick={() => {
                      setTranslationType('categories');
                      setSelectedCategory(null);
                      setEditingTranslation(null);
                    }}
                    className={`px-4 py-2 rounded ${translationType === 'categories'
                      ? 'bg-primary-600 text-white'
                      : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
                      }`}
                  >
                    Категории
                  </button>
                </div>

                {translationType === 'dishes' && (
                  <>
                    <div className="bg-white rounded-xl border border-gray-100 p-5">
                      <h2 className="text-xl font-bold mb-4">Выберите блюдо для перевода</h2>
                      <select
                        value={selectedDish || ''}
                        onChange={(e) => setSelectedDish(e.target.value)}
                        className="input w-full"
                      >
                        <option value="">Выберите блюдо</option>
                        {dishes.map(dish => (
                          <option key={dish.id} value={dish.id}>{dish.name}</option>
                        ))}
                      </select>
                    </div>

                    {selectedDish && (
                      <div className="space-y-4">
                        {restaurantLanguages.filter(lang => lang.languageCode !== 'ru').map(lang => {
                          const langInfo = AVAILABLE_LANGUAGES.find(l => l.code === lang.languageCode);
                          const translation = translations.find(t => t.languageCode === lang.languageCode);
                          const isEditing = editingTranslation?.languageCode === lang.languageCode;

                          return (
                            <div key={lang.languageCode} className="bg-white rounded-xl border border-gray-100 p-5">
                              <div className="flex items-center justify-between mb-3">
                                <h3 className="text-lg font-semibold">{langInfo?.name}</h3>
                                {!isEditing && (
                                  <button
                                    onClick={() => setEditingTranslation({ languageCode: lang.languageCode, name: translation?.name || '', description: translation?.description || '' })}
                                    className="text-primary-600 hover:text-primary-700 disabled:opacity-60 disabled:cursor-not-allowed"
                                    disabled={isLanguageInherited}
                                  >
                                    Редактировать
                                  </button>
                                )}

                              </div>

                              {isEditing ? (
                                <div className="space-y-3">
                                  <div>
                                    <label className="block text-sm font-medium mb-1">Название</label>
                                    <input
                                      type="text"
                                      value={editingTranslation.name}
                                      onChange={(e) => setEditingTranslation({ ...editingTranslation, name: e.target.value })}
                                      className="input w-full"
                                      placeholder="Название блюда"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-sm font-medium mb-1">Описание</label>
                                    <textarea
                                      value={editingTranslation.description || ''}
                                      onChange={(e) => setEditingTranslation({ ...editingTranslation, description: e.target.value })}
                                      className="input w-full"
                                      rows="3"
                                      placeholder="Описание блюда"
                                    />
                                  </div>
                                  <div className="flex gap-2">
                                    <button
                                      onClick={() => saveTranslation(editingTranslation)}
                                      className="flex-1 px-4 py-2.5 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-60 disabled:cursor-not-allowed transition-colors text-sm font-medium"
                                      disabled={isLanguageInherited}
                                    >
                                      Сохранить
                                    </button>
                                    <button
                                      onClick={() => setEditingTranslation(null)}
                                      className="flex-1 px-4 py-2.5 border border-gray-200 rounded-lg text-gray-700 bg-white hover:bg-gray-50 transition-colors text-sm font-medium"
                                    >
                                      Отмена
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <div className="text-gray-700 space-y-1">
                                  <p><span className="font-medium">Название:</span> {translation?.name || '—'}</p>
                                  <p><span className="font-medium">Описание:</span> {translation?.description || '—'}</p>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}

                {translationType === 'categories' && (
                  <>
                    <div className="bg-white rounded-xl border border-gray-100 p-5">
                      <h2 className="text-xl font-bold mb-4">Выберите категорию для перевода</h2>
                      <select
                        value={selectedCategory || ''}
                        onChange={(e) => setSelectedCategory(e.target.value)}
                        className="input w-full"
                      >
                        <option value="">Выберите категорию</option>
                        {categories.map(category => (
                          <option key={category.id} value={category.id}>{category.name}</option>
                        ))}
                      </select>
                    </div>

                    {selectedCategory && (
                      <div className="space-y-4">
                        {restaurantLanguages.filter(lang => lang.languageCode !== 'ru').map(lang => {
                          const langInfo = AVAILABLE_LANGUAGES.find(l => l.code === lang.languageCode);
                          const translation = categoryTranslations.find(t => t.languageCode === lang.languageCode);
                          const isEditing = editingTranslation?.languageCode === lang.languageCode;

                          return (
                            <div key={lang.languageCode} className="bg-white rounded-xl border border-gray-100 p-5">
                              <div className="flex items-center justify-between mb-3">
                                <h3 className="text-lg font-semibold">{langInfo?.name}</h3>
                                {!isEditing && (
                                  <button
                                    onClick={() => setEditingTranslation({ languageCode: lang.languageCode, name: translation?.name || '', description: translation?.description || '' })}
                                    className="text-primary-600 hover:text-primary-700 disabled:opacity-60 disabled:cursor-not-allowed"
                                    disabled={isLanguageInherited}
                                  >
                                    Редактировать
                                  </button>
                                )}
                              </div>

                              {isEditing ? (
                                <div className="space-y-3">
                                  <div>
                                    <label className="block text-sm font-medium mb-1">Название</label>
                                    <input
                                      type="text"
                                      value={editingTranslation.name}
                                      onChange={(e) => setEditingTranslation({ ...editingTranslation, name: e.target.value })}
                                      className="input w-full"
                                      placeholder="Название категории"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-sm font-medium mb-1">Описание</label>
                                    <textarea
                                      value={editingTranslation.description || ''}
                                      onChange={(e) => setEditingTranslation({ ...editingTranslation, description: e.target.value })}
                                      className="input w-full"
                                      rows="3"
                                      placeholder="Описание категории"
                                    />
                                  </div>
                                  <div className="flex gap-2">
                                    <button
                                      onClick={() => saveCategoryTranslation(editingTranslation)}
                                      className="flex-1 px-4 py-2.5 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-60 disabled:cursor-not-allowed transition-colors text-sm font-medium"
                                      disabled={isLanguageInherited}
                                    >
                                      Сохранить
                                    </button>
                                    <button
                                      onClick={() => setEditingTranslation(null)}
                                      className="flex-1 px-4 py-2.5 border border-gray-200 rounded-lg text-gray-700 bg-white hover:bg-gray-50 transition-colors text-sm font-medium"
                                    >
                                      Отмена
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <div className="text-gray-700 space-y-1">
                                  <p><span className="font-medium">Название:</span> {translation?.name || '—'}</p>
                                  <p><span className="font-medium">Описание:</span> {translation?.description || '—'}</p>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {activeTab === 'interface' && (
              <div className="space-y-5">
                <div className="rounded-xl border border-blue-100 bg-blue-50 p-4 text-sm text-blue-900">
                  Переводите подписи кнопок, корзины и других элементов QR-меню. Если оставить поле пустым, будет показан встроенный перевод.
                  Для фраз с переменными сохраняйте обозначения в фигурных скобках, например {'{{name}}'}.
                </div>

                {editableUiLanguages.length > 0 ? (
                  <>
                    <div className="rounded-xl border border-gray-100 bg-white p-5">
                      <label className="mb-2 block text-sm font-medium text-gray-700">Язык перевода</label>
                      <select
                        value={selectedUiLanguage}
                        onChange={(event) => setSelectedUiLanguage(event.target.value)}
                        className="input w-full"
                        disabled={isLanguageInherited}
                      >
                        {editableUiLanguages.map(lang => {
                          const language = AVAILABLE_LANGUAGES.find(item => item.code === lang.languageCode);
                          return (
                            <option key={lang.languageCode} value={lang.languageCode}>
                              {language?.name || lang.languageCode.toUpperCase()}
                            </option>
                          );
                        })}
                      </select>
                    </div>

                    <div className="space-y-3">
                      {CUSTOMER_MENU_PHRASES.map(phrase => (
                        <label key={phrase.key} className="block rounded-xl border border-gray-100 bg-white p-4">
                          <span className="mb-2 block text-sm font-medium text-gray-700">{phrase.sourceText}</span>
                          <input
                            type="text"
                            value={uiTranslations[selectedUiLanguage]?.[phrase.key] || ''}
                            onChange={(event) => updateUiTranslation(phrase.key, event.target.value)}
                            className="input w-full"
                            placeholder="Оставьте пустым, чтобы использовать встроенный перевод"
                            disabled={isLanguageInherited}
                          />
                        </label>
                      ))}
                    </div>

                    <button
                      onClick={saveUiTranslations}
                      disabled={savingUiTranslations || isLanguageInherited}
                      className="w-full rounded-lg bg-green-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {savingUiTranslations ? 'Сохранение...' : 'Сохранить переводы интерфейса'}
                    </button>
                  </>
                ) : (
                  <div className="rounded-xl border border-gray-100 bg-white p-5 text-sm text-gray-600">
                    Сначала включите хотя бы один язык кроме русского во вкладке «Языки ресторана».
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
};

export default LanguageSettingsPage;
