
import React, { useEffect, useRef, useState } from 'react';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  View,
  SafeAreaView,
  Text as RNText,
  ScrollView,
  StyleSheet,
  StatusBar,
  TouchableOpacity,
  Pressable,
  TextInput,
  Alert,
  ActivityIndicator,
  Linking,
  Image,
  Platform,
  Modal,
  LayoutAnimation,
} from 'react-native';

import type { Session } from '@supabase/supabase-js';
import { WebView } from 'react-native-webview';
import { supabase } from './supabase';

const CARGO_LOCATION_TASK = 'imsiya-cargo-live-location';
const CARGO_ACTIVE_BOOKING_KEY = 'imsiya:cargo:active-booking';
const CARGO_ACTIVE_DRIVER_KEY = 'imsiya:cargo:active-driver';

if (Platform.OS !== 'web') {
  TaskManager.defineTask(CARGO_LOCATION_TASK, async ({ data, error }) => {
    if (error) return;
    const locations = (data as any)?.locations;
    const location = Array.isArray(locations) ? locations[locations.length - 1] : null;
    if (!location?.coords) return;
    const bookingId = await AsyncStorage.getItem(CARGO_ACTIVE_BOOKING_KEY);
    const driverId = await AsyncStorage.getItem(CARGO_ACTIVE_DRIVER_KEY);
    if (!bookingId || !driverId) return;
    const { data: booking, error: bookingError } = await supabase.from('cargo_bookings').select('status').eq('id', bookingId).maybeSingle();
    if (bookingError) return;
    if (!booking || !['picked_up', 'in_transit'].includes(booking.status)) {
      if (await Location.hasStartedLocationUpdatesAsync(CARGO_LOCATION_TASK)) {
        await Location.stopLocationUpdatesAsync(CARGO_LOCATION_TASK);
      }
      await AsyncStorage.multiRemove([CARGO_ACTIVE_BOOKING_KEY, CARGO_ACTIVE_DRIVER_KEY]);
      return;
    }
    await supabase.from('cargo_tracking_locations').upsert({
      booking_id: bookingId,
      driver_id: driverId,
      latitude: location.coords.latitude,
      longitude: location.coords.longitude,
      accuracy_m: location.coords.accuracy ?? null,
      heading: location.coords.heading ?? null,
      speed_mps: location.coords.speed ?? null,
      recorded_at: new Date(location.timestamp || Date.now()).toISOString(),
      updated_at: new Date().toISOString(),
    }, { onConflict: 'booking_id' });
  });
}

type Product = {
  id: string;
  name: string;
  price: number;
  original_price?: number | null;
  image_url: string | null;
  image_urls: string[];
  stock: number;
  category: string;
  description?: string;
  seller_id?: string;
  shop_name?: string;
  shop_county?: string;
  shop_country?: string;
  size_options?: string[];
  product_variants?: ProductVariant[];
};

type ProductVariant = { id: string; label: string; price: number; stock: number; image_url?: string | null };
const PRODUCT_COLOR_SWATCHES: { name: string; hex: string }[] = [
  { name: 'Black', hex: '#171717' }, { name: 'White', hex: '#FFFFFF' },
  { name: 'Red', hex: '#E53935' }, { name: 'Blue', hex: '#246BFD' },
  { name: 'Green', hex: '#239B56' }, { name: 'Yellow', hex: '#F4D03F' },
  { name: 'Pink', hex: '#F48FB1' }, { name: 'Purple', hex: '#8E44AD' },
  { name: 'Grey', hex: '#9E9E9E' }, { name: 'Brown', hex: '#795548' },
  { name: 'Beige', hex: '#D8C3A5' }, { name: 'Silver', hex: '#C0C0C0' },
  { name: 'Gold', hex: '#D4AF37' },
];
const getVariantColorName = (label: string) => String(label || '').split('/')[0].trim();
const getVariantColorHex = (label: string) => PRODUCT_COLOR_SWATCHES.find(color => color.name.toLowerCase() === getVariantColorName(label).toLowerCase())?.hex;

type CartItem = Product & {
  quantity: number;
  cartLineId: string;
  variant_id?: string;
  variant_label?: string;
};

type Shop = {
  id: string;
  shop_name: string;
  description: string | null;
  phone: string | null;
  country?: string | null;
  county?: string | null;
  active: boolean;
};

type Category = {
  id: string;
  name: string;
  parent_id?: string | null;
};

const SHOE_SIZES = Array.from({ length: 35 }, (_, index) => `EU${index + 16}`);
const SHOES_CATEGORY_ID = 'f0a0f32f-817b-4a2d-937a-f039dcef4efa';
const isShoesCategoryName = (name: string) => /shoe|footwear|sneaker|trainer|boot|sandal|bag|kabo|viatu|الأحذية|أحذيه|حقائب/i.test(String(name || ''));

const categories = [
  'Dhammaan',
  'All Sweets',
  'Fashion & Clothing',
  'Phones & Electronics',
  'Shoes & Bags',
  'Home & Kitchen',
  'Beauty & Personal Care',
  'Food & Groceries',
  'Baby & Kids',
  'Sports & Outdoors',
  'Automotive',
  'Books & Stationery',
  'Tools & Hardware',
  'Garden & Outdoor',
  'Other Products',
];

const MARKETPLACE_CATEGORY_TRANSLATIONS: Record<string, Record<string, string>> = {
  'Fashion & Clothing': { en: 'Fashion & Clothing', so: 'Dharka iyo moodada', sw: 'Mitindo na mavazi', ar: 'الأزياء والملابس' },
  'Phones & Electronics': { en: 'Phones & Electronics', so: 'Telefoonno iyo elektaroonig', sw: 'Simu na vifaa vya elektroniki', ar: 'الهواتف والإلكترونيات' },
  'Shoes & Bags': { en: 'Shoes & Bags', so: 'Kabo iyo boorsooyin', sw: 'Viatu na mifuko', ar: 'الأحذية والحقائب' },
  'Home & Kitchen': { en: 'Home & Kitchen', so: 'Guriga iyo jikada', sw: 'Nyumbani na jikoni', ar: 'المنزل والمطبخ' },
  'Furniture': { en: 'Furniture', so: 'Alaabta guriga', sw: 'Samani', ar: 'الأثاث' },
  'Beauty & Personal Care': { en: 'Beauty & Personal Care', so: 'Qurux iyo daryeel qofeed', sw: 'Urembo na huduma binafsi', ar: 'الجمال والعناية الشخصية' },
  'Food & Groceries': { en: 'Food & Groceries', so: 'Cunto iyo raashin', sw: 'Chakula na bidhaa za dukani', ar: 'الطعام والبقالة' },
  'Baby & Kids': { en: 'Baby & Kids', so: 'Dhallaanka iyo carruurta', sw: 'Watoto wachanga na watoto', ar: 'الأطفال والرضّع' },
  'Sports & Outdoors': { en: 'Sports & Outdoors', so: 'Ciyaaraha iyo bannaanka', sw: 'Michezo na shughuli za nje', ar: 'الرياضة والأنشطة الخارجية' },
  'Automotive': { en: 'Automotive', so: 'Baabuur iyo agabkooda', sw: 'Magari na vifaa vyake', ar: 'السيارات ومستلزماتها' },
  'Books & Stationery': { en: 'Books & Stationery', so: 'Buugaag iyo qalabka qoraalka', sw: 'Vitabu na vifaa vya kuandikia', ar: 'الكتب والقرطاسية' },
  'Tools & Hardware': { en: 'Tools & Hardware', so: 'Qalabka shaqada iyo dhismaha', sw: 'Zana na vifaa vya ujenzi', ar: 'الأدوات ومستلزمات البناء' },
  'Garden & Outdoor': { en: 'Garden & Outdoor', so: 'Beerta iyo bannaanka', sw: 'Bustani na shughuli za nje', ar: 'الحدائق والهواء الطلق' },
  'Other Products': { en: 'Other Products', so: 'Badeecooyin kale', sw: 'Bidhaa nyingine', ar: 'منتجات أخرى' },
};

const getSubcategoryImage = (name: string) => {
  const normalize = (input: string) => String(input || '').toLowerCase().replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  const value = normalize(name);

  // Keep the two missing All Sweets cards matched across English and Somali/Swahili labels.
  if (/^(biscuit|biscuits|cookies|cookie|buskut|biskuti)$/.test(value)) {
    return 'https://dmrqkbkq8el9i.cloudfront.net/Pictures/2000xAny/9/7/3/168973_biscuits_316446.jpg';
  }
  if (/^(chocolate|chocolates|chocolet|shukulaato|shukulaatada|chokoleti)$/.test(value)) {
    return 'https://www.delumani.fr/cdn/shop/articles/ciocolata-diferite-feluri-200kb_9aae19f8-4d88-44ae-afc1-1071e572329f.jpg?v=1770482608';
  }

  // Main department images are separate from the images used on the subcategory page.
  const mainCategoryPhotos: Record<string, string> = {
    'fashion & clothing': 'photo-1483985988355-763728e1935b',
    'shoes & bags': 'photo-1543163521-1bf539c55dd2',
    'baby & kids': 'photo-1516627145497-ae6968895b74',
    'baby and kids': 'photo-1516627145497-ae6968895b74',
    'home & kitchen': 'photo-1600210492486-724fe5c67fb0',
    'sports & outdoors': 'photo-1461896836934-ffe607ba8211',
    'sports and outdoors': 'photo-1461896836934-ffe607ba8211',
    'tools & hardware': 'photo-1504148455328-c376907d081c',
    'garden & outdoor': 'photo-1416879595882-3373a0480b5b',
    'garden and outdoor': 'photo-1416879595882-3373a0480b5b',
    'books & stationery': 'photo-1455390582262-044cdead277a',
    'automotive': 'photo-1492144534655-ae79c964c9d7',
    'phones & electronics': 'photo-1511707171634-5f897ff02aa9',
    'beauty & personal care': 'photo-1556228720-195a672e8a03',
    'food & groceries': 'photo-1542838132-92c53300491e',
    'all sweets': 'photo-1578985545062-69928b1d9587',
    'other products': 'photo-1472851294608-062f824d29cc',
  };
  if (value === 'furniture') {
    return 'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?auto=format&fit=crop&w=640&q=82&v=20261223';
  }
  const mainCategoryPhotoUrls: Record<string, string> = {
    'shoes & bags': 'https://crescentmall.az/resized/fit1914x1736/center/pages/184/abc01235.jpg',
    'garden & outdoor': 'https://ik.imagekit.io/h57exppca/Web-image/gardening-tools-equipment.webp',
    'garden and outdoor': 'https://ik.imagekit.io/h57exppca/Web-image/gardening-tools-equipment.webp',
    'books & stationery': 'https://undertherowantrees.co.uk/cdn/shop/collections/gift-ideas-170552.jpg?v=1749724746',
  };
  if (mainCategoryPhotoUrls[value]) return mainCategoryPhotoUrls[value];
  if (mainCategoryPhotos[value]) {
    return `https://images.unsplash.com/${mainCategoryPhotos[value]}?auto=format&fit=crop&w=640&q=82&v=20261223`;
  }

  // Use a clearly identifiable toddler sneaker photo for Kids Shoes.
  if (value === 'kids shoes' || value === 'kids footwear' || value === 'children shoes') {
    return 'https://conguitos.shop/cdn/shop/collections/BEBE-MB_3294a05e-68aa-40fd-9e2e-7ed93c5dc28c.jpg?v=1744228935';
  }

  // One explicit photo per subcategory. Exact-name matching prevents a broad
  // word such as "car", "shoe", "food" or "clothing" stealing another card's image.
  const photoByCategory: Record<string, string> = {
    'cake': 'https://images.unsplash.com/photo-1578985545062-69928b1d9587?auto=format&fit=crop&w=800&q=85',
    'biscuit': 'https://dmrqkbkq8el9i.cloudfront.net/Pictures/2000xAny/9/7/3/168973_biscuits_316446.jpg',
    'biscuits': 'https://dmrqkbkq8el9i.cloudfront.net/Pictures/2000xAny/9/7/3/168973_biscuits_316446.jpg',
    'halwa': 'https://www.mysomalifood.com/wp-content/uploads/2009/06/halwa.jpg',
    'xalwo': 'https://www.mysomalifood.com/wp-content/uploads/2009/06/halwa.jpg',
    'chocolate': 'https://www.delumani.fr/cdn/shop/articles/ciocolata-diferite-feluri-200kb_9aae19f8-4d88-44ae-afc1-1071e572329f.jpg?v=1770482608',
    'other sweets': 'https://mangilalsweets.com/assets/Traditional%20Indian%20Sweets.png',
    'men clothing': 'photo-1552374196-1ab2a1c593e8',
    'women clothing': 'photo-1539109136881-3be0616acf4b',
    'kids clothing': 'photo-1519238263530-99bdd11df2ea',
    'traditional wear': 'photo-1603123853880-a92f4b7a1e7b',
    'accessories': 'photo-1512496015851-a90fb38ba796',

    'mobile phones': 'photo-1511707171634-5f897ff02aa9',
    'tablets': 'photo-1544244015-0df4b3ffc6b0',
    'laptops & computers': 'photo-1498050108023-c5249f4df085',
    'televisions': 'photo-1593359677879-a4bb92f829d1',
    'audio & headphones': 'photo-1505740420928-5e560c06d30e',
    'cameras': 'photo-1516035069371-29a1b244cc32',
    'electronics accessories': 'photo-1503602642458-232111445657',

    'men shoes': 'photo-1603191659812-ee978eeeef76',
    'women shoes': 'photo-1543163521-1bf539c55dd2',
    'kids shoes': 'photo-1707013537977-90e0a6cfa484',
    'handbags': 'photo-1584917865442-de89df76afd3',
    'backpacks': 'photo-1553062407-98eeb64c6a62',

    'furniture': 'photo-1555041469-a586c61ea9bc',
    'kitchen appliances': 'photo-1556911220-bff31c812dba',
    'home decor': 'photo-1600210492486-724fe5c67fb0',
    'bedding & bath': 'photo-1631049307264-da0ec9d70304',
    'lighting': 'photo-1507473885765-e6ed057f782c',

    'skincare': 'photo-1556228720-195a672e8a03',
    'hair care': 'photo-1527799820374-dcf8d9d4a388',
    'makeup': 'photo-1522335789203-aabd1fc54bc9',
    'fragrance': 'photo-1594035910387-fea47794261f',
    'personal care': 'photo-1608248543803-ba4f8c70ae0b',

    'fresh food': 'photo-1542838132-92c53300491e',
    'packaged food': 'photo-1604908176997-125f25cc6f3d',
    'drinks': 'photo-1544145945-f90425340c7e',
    'household essentials': 'photo-1583947215259-38e31be8751f',

    'baby clothing': 'photo-1519689680058-324335c77eba',
    'toys': 'photo-1558060370-d644479cb6f7',
    'baby care': 'photo-1769836215232-8ec8e1456b97',
    'school supplies': 'photo-1455390582262-044cdead277a',

    // Sports & Outdoors: equipment, camping, athletic clothing, and team play.
    'fitness equipment': 'photo-1571019613454-1cb2f99b2d8b',
    'fitnes equipment': 'photo-1571019613454-1cb2f99b2d8b',
    'fitness equipments': 'photo-1571019613454-1cb2f99b2d8b',
    'sportswear': 'photo-1623285512357-ff3b9a7579ea',
    'sports wear': 'photo-1623285512357-ff3b9a7579ea',
    'team sports': 'photo-1521412644187-c49fa049e84d',
    'team sport': 'photo-1521412644187-c49fa049e84d',
    'outdoor & camping': 'photo-1473448912268-2022ce9509d8',
    'outdoor and camping': 'photo-1473448912268-2022ce9509d8',

    'cars': 'photo-1503376780353-7e6692767b70',
    'motorcycles': 'photo-1558981806-ec527fa84c39',
    'bajaj & tuk tuk': 'photo-1549317661-bd32c8ce0db2',
    'vehicle spare parts': 'photo-1486262715619-67b85e0b08d3',
    'car accessories': 'photo-1487754180451-c456f719a1fc',

    'books': 'photo-1512820790803-83ca734da794',
    'office supplies': 'photo-1497366754035-f200968a6e72',
    'school stationery': 'photo-1455390582262-044cdead277a',

    'building': 'photo-1504307651254-35680f356dfd',
    'power tools': 'photo-1504148455328-c376907d081c',
    'hand tools': 'photo-1581147036324-c1c89c2c8a0b',
    'hand tool': 'photo-1581147036324-c1c89c2c8a0b',
    'hands tool': 'photo-1581147036324-c1c89c2c8a0b',
    'hands tools': 'photo-1581147036324-c1c89c2c8a0b',
    'building materials': 'photo-1504307651254-35680f356dfd',
    'electrical supplies': 'photo-1621905251189-08b45d6a269e',

    'plants & seeds': 'photo-1416879595882-3373a0480b5b',
    'gardening tools': 'photo-1599685315640-6ec7c3a9b6a4',
    'outdoor furniture': 'photo-1600607687939-ce8a6c25118c',
    'outdoor equipment': 'photo-1500530855697-b586d89ba3ee',

    'other items': 'photo-1472851294608-062f824d29cc',
  };

  // Use a direct, category-specific hand-tools image URL (not an Unsplash ID).
  // This avoids the blank card caused by the previous remote image source.
  if (value.includes('hand tool') || value.includes('hands tool')) {
    return 'https://www.testkompassen.se/assets/_resampled/PadWyI1MTIiLCIzODQiLCJGRkZGRkYiLDBd/olika-sorters-verktygspaket.jpg';
  }

  // Handle small naming variations from translated or older category records.
  const aliases: Record<string, string> = {
    'laptops and computers': 'laptops & computers',
    'audio and headphones': 'audio & headphones',
    'bedding and bath': 'bedding & bath',
    'outdoor and camping': 'outdoor & camping',
    'bajaj and tuk tuk': 'bajaj & tuk tuk',
    'plants and seeds': 'plants & seeds',
    'men footwear': 'men shoes',
    'women footwear': 'women shoes',
    'children shoes': 'kids shoes',
    'kids footwear': 'kids shoes',
    'children clothing': 'kids clothing',
    'men apparel': 'men clothing',
    'women apparel': 'women clothing',
  };
  if (value === 'packaged food') {
    return 'https://www.ketegroup.com/wp-content/uploads/2024/04/food-2.webp';
  }

  const subcategoryPhotoUrls: Record<string, string> = {
    // Sports & Outdoors cards use direct, category-specific photos rather than generic scenery.
    'fitness equipment': 'https://haloleisure.org.uk/wp-content/uploads/2024/06/61F6B675-29F8-477E-ADB0-EF698E3D18E8.jpg',
    'fitnes equipment': 'https://haloleisure.org.uk/wp-content/uploads/2024/06/61F6B675-29F8-477E-ADB0-EF698E3D18E8.jpg',
    'fitness equipments': 'https://haloleisure.org.uk/wp-content/uploads/2024/06/61F6B675-29F8-477E-ADB0-EF698E3D18E8.jpg',
    'outdoor & camping': 'https://hikeware.co.uk/cdn/shop/articles/EssentialCampingGearEveryUKWildCamperNeeds23684image-1776782936685.png?v=1776782968',
    'outdoor and camping': 'https://hikeware.co.uk/cdn/shop/articles/EssentialCampingGearEveryUKWildCamperNeeds23684image-1776782936685.png?v=1776782968',
    'sportswear': 'https://www.prodirectsport.com/cdn/shop/files/TAB_MIXED_REPLICA_300726.jpg?v=1785411451&width=800',
    'sports wear': 'https://www.prodirectsport.com/cdn/shop/files/TAB_MIXED_REPLICA_300726.jpg?v=1785411451&width=800',
    'team sports': 'https://images.rawpixel.com/image_social_landscape/cHJpdmF0ZS9sci9pbWFnZXMvd2Vic2l0ZS8yMDI1LTA0L3NyLWltYWdlLTA3MDQyMDI1LWtuYjAyLXMtMDY1XzEuanBn.jpg',
    'team sport': 'https://images.rawpixel.com/image_social_landscape/cHJpdmF0ZS9sci9pbWFnZXMvd2Vic2l0ZS8yMDI1LTA0L3NyLWltYWdlLTA3MDQyMDI1LWtuYjAyLXMtMDY1XzEuanBn.jpg',
    'traditional wear': 'https://images.pexels.com/photos/32760936/pexels-photo-32760936.jpeg?auto=compress&cs=tinysrgb&w=900',
    'electronics accessories': 'https://www.tusaccesoriospr.com/cdn/shop/files/DALL_E_2024-09-12_11.07.47_-_A_clean_and_modern_image_representing_the_Cell_Phone_Accessories_category._The_image_should_feature_a_variety_of_accessories_such_as_phone_cases_ch.webp?crop=center&height=2048&v=1731946450&width=2048',
    // Automotive subcategories: each card gets a photo of the actual vehicle or parts.
    'bajaj and tuk tuk': 'https://silodrome.com/wp-content/uploads/2025/02/Bajaj-Tuk-Tuk-19.jpg',
    'bajaj & tuk tuk': 'https://silodrome.com/wp-content/uploads/2025/02/Bajaj-Tuk-Tuk-19.jpg',
    'bajaj tuk tuk': 'https://silodrome.com/wp-content/uploads/2025/02/Bajaj-Tuk-Tuk-19.jpg',
    'car accessories': 'https://www.chopracardecor.com/assets/home-aboutus.webp',
    'cars': 'https://cdn.fleetnews.co.uk/web-clean/1/root/motability-operations-14853998-cropped_w1200_h900.jpg',
    'motorcycles': 'https://images.unsplash.com/photo-1558981806-ec527fa84c39?auto=format&fit=crop&w=900&q=85',
    'motorcycle': 'https://images.unsplash.com/photo-1558981806-ec527fa84c39?auto=format&fit=crop&w=900&q=85',
    'motocycles': 'https://images.unsplash.com/photo-1558981806-ec527fa84c39?auto=format&fit=crop&w=900&q=85',
    'vehicle spare parts': 'https://s.alicdn.com/@sc04/kf/Hd4a8a94016ac4fc297a43db9cedb487fp/2025-High-Quality-New-OEM-Auto-Parts-Headlight-Bumper-Fender-Taillight-Glass-for-HAVAL-H6-Dago-Raptor-H5-H9.jpg',
    'electronics accessory': 'https://www.tusaccesoriospr.com/cdn/shop/files/DALL_E_2024-09-12_11.07.47_-_A_clean_and_modern_image_representing_the_Cell_Phone_Accessories_category._The_image_should_feature_a_variety_of_accessories_such_as_phone_cases_ch.webp?crop=center&height=2048&v=1731946450&width=2048',
    'electronic accessories': 'https://www.tusaccesoriospr.com/cdn/shop/files/DALL_E_2024-09-12_11.07.47_-_A_clean_and_modern_image_representing_the_Cell_Phone_Accessories_category._The_image_should_feature_a_variety_of_accessories_such_as_phone_cases_ch.webp?crop=center&height=2048&v=1731946450&width=2048',
    'accessories': 'https://app.helllobusiness.com/media/catalog/category/Screenshot_2025-02-18_182135.png',
    'baby car': 'https://www.adayinmollywood.com/images/generated/2026-top-baby-strollers-for-new-parents-safety-and-comfort.png',
    'baby clothing': 'https://kentuckybelleboutique.com/cdn/shop/articles/the-best-baby-clothes-for-new-parents.png?v=1760506657',
    'office supplies': 'https://cdn.prod.website-files.com/67ac3a38c2c61bce37ee715c/684b0def95ad7e6555a1e588_sorted%20office%20supplies.webp',
    'office supply': 'https://cdn.prod.website-files.com/67ac3a38c2c61bce37ee715c/684b0def95ad7e6555a1e588_sorted%20office%20supplies.webp',
    'school stationery': 'https://aristocbooklex.com/uploads/categories/aristoc-back-2school-collection-2-6a0b7f5399cf4643022996.jpg',
    'school stationeries': 'https://aristocbooklex.com/uploads/categories/aristoc-back-2school-collection-2-6a0b7f5399cf4643022996.jpg',
    'school supplies': 'https://image.made-in-china.com/2f0j00WyNMePwaSpoB/Back-to-School-Supplies-Pack-Kids-Student-Stationery-Set-School-Supply-Kit-Back-to-School-Essentials-Children-Stationery-Set.webp',

    // Garden & Outdoor subcategories: clear, matching product photos.
    'gardening tools': 'https://a.allegroimg.com/original/11b1ca/82ae6c04450d93ae9ccced00c912/NARZEDZIA-OGRODNICZE-ZESTAW-5-szt-LOPATKA-GRABIE-MOTYCZKA-PAZURKI-REKAWICE',
    'garden tools': 'https://a.allegroimg.com/original/11b1ca/82ae6c04450d93ae9ccced00c912/NARZEDZIA-OGRODNICZE-ZESTAW-5-szt-LOPATKA-GRABIE-MOTYCZKA-PAZURKI-REKAWICE',
    'outdoor equipment': 'https://hikeware.co.uk/cdn/shop/articles/EssentialCampingGearEveryUKWildCamperNeeds23684image-1776782936685.png?v=1776782968',
    'outdoor equipments': 'https://hikeware.co.uk/cdn/shop/articles/EssentialCampingGearEveryUKWildCamperNeeds23684image-1776782936685.png?v=1776782968',
    'outdoor furniture': 'https://images.thdstatic.com/productImages/6b4bbc89-e350-4766-b78f-5516342d6085/svn/crestlive-products-patio-dining-sets-cl-t12bn210d38b-64_1000.jpg',
    'garden furniture': 'https://images.thdstatic.com/productImages/6b4bbc89-e350-4766-b78f-5516342d6085/svn/crestlive-products-patio-dining-sets-cl-t12bn210d38b-64_1000.jpg',
    'plants and seeds': 'https://cdn.shopify.com/s/files/1/0744/1206/5010/files/Plant_Seeds_Ecommerce_Trends_2026_What_Shoppers_Are_Searching_For_I.png?v=1768286557',
    'plants & seeds': 'https://cdn.shopify.com/s/files/1/0744/1206/5010/files/Plant_Seeds_Ecommerce_Trends_2026_What_Shoppers_Are_Searching_For_I.png?v=1768286557',
    'plants and seed': 'https://cdn.shopify.com/s/files/1/0744/1206/5010/files/Plant_Seeds_Ecommerce_Trends_2026_What_Shoppers_Are_Searching_For_I.png?v=1768286557',

  };
  if (subcategoryPhotoUrls[value]) return subcategoryPhotoUrls[value];

  const key = aliases[value] || value;
  const photo = photoByCategory[key] || 'photo-1472851294608-062f824d29cc';
  // Some category mappings are complete image URLs, while others are Unsplash photo IDs.
  // Return complete URLs unchanged so All Sweets cards do not get broken nested URLs.
  if (photo.startsWith('http://') || photo.startsWith('https://')) return photo;
  return `https://images.unsplash.com/${photo}?auto=format&fit=crop&w=640&q=82`;
};

const getSubcategoryIcon = (name: string) => {
  const value = String(name || '').toLowerCase();
  if (value.includes('phone') || value.includes('mobile')) return '📱';
  if (value.includes('laptop') || value.includes('computer')) return '💻';
  if (value.includes('tv') || value.includes('television')) return '📺';
  if (value.includes('shoe')) return '👟';
  if (value.includes('bag') || value.includes('backpack')) return '👜';
  if (value.includes('men')) return '👔';
  if (value.includes('women')) return '👗';
  if (value.includes('kid') || value.includes('baby')) return '🧸';
  if (value.includes('car') || value.includes('vehicle')) return '🚗';
  if (value.includes('motorcycle') || value.includes('bajaj')) return '🏍️';
  if (value.includes('book')) return '📚';
  if (value.includes('tool') || value.includes('power')) return '🛠️';
  if (value.includes('food') || value.includes('fresh')) return '🥬';
  if (value.includes('skin') || value.includes('makeup')) return '🧴';
  if (value.includes('furniture')) return '🛋️';
  if (value.includes('kitchen') || value.includes('appliance')) return '🍳';
  if (value.includes('sport') || value.includes('fitness')) return '⚽';
  if (value.includes('garden') || value.includes('plant')) return '🌱';
  return '🛍️';
};

const translateMarketplaceCategory = (value: string, language: string) => {
  const key = Object.keys(MARKETPLACE_CATEGORY_TRANSLATIONS).find(
    item => item.toLowerCase() === String(value || '').trim().toLowerCase()
  );
  if (key) return MARKETPLACE_CATEGORY_TRANSLATIONS[key][language] || key;
  return translateSweetName(value, language);
};


const SWEET_TERM_TRANSLATIONS: Record<string, string[]> = {
  en: ['Biscuit','Halwa','Cake','Chocolate','Other sweets','All'],
  so: ['Buskut','Xalwo','Keeg','Shukulaato','Macmacaan kale','Dhammaan'],
  ar: ['بسكويت','حلاوة','كعكة','شوكولاتة','حلويات أخرى','الكل'],
  sw: ['Biskuti','Halwa','Keki','Chokoleti','Vitamu vingine','Zote'],
  fr: ['Biscuit','Halva','Gâteau','Chocolat','Autres douceurs','Tout'],
  es: ['Galleta','Halva','Pastel','Chocolate','Otros dulces','Todos'],
  zh: ['饼干','哈尔瓦','蛋糕','巧克力','其他甜点','全部'],
  hi: ['बिस्कुट','हलवा','केक','चॉकलेट','अन्य मिठाइयाँ','सभी'],
  pt: ['Biscoito','Halva','Bolo','Chocolate','Outros doces','Todos'],
  de: ['Keks','Halwa','Kuchen','Schokolade','Andere Süßigkeiten','Alle'],
  tr: ['Bisküvi','Helva','Kek','Çikolata','Diğer tatlılar','Tümü'],
  ru: ['Печенье','Халва','Торт','Шоколад','Другие сладости','Все'],
  ja: ['ビスケット','ハルヴァ','ケーキ','チョコレート','その他のお菓子','すべて'],
  ko: ['비스킷','할와','케이크','초콜릿','기타 디저트','전체'],
  it: ['Biscotto','Halva','Torta','Cioccolato','Altri dolci','Tutti'],
  nl: ['Koekje','Halva','Taart','Chocolade','Andere zoetigheden','Alles'],
  bn: ['বিস্কুট','হালুয়া','কেক','চকোলেট','অন্যান্য মিষ্টি','সব'],
  id: ['Biskuit','Halwa','Kue','Cokelat','Manisan lainnya','Semua'],
  ur: ['بسکٹ','حلوہ','کیک','چاکلیٹ','دیگر مٹھائیاں','سب'],
  am: ['ብስኩት','ሃልዋ','ኬክ','ቸኮሌት','ሌሎች ጣፋጮች','ሁሉም'],
  ha: ['Biskit','Halwa','Kek','Cakulan','Sauran kayan zaki','Duka'],
  yo: ['Bisikiti','Halwa','Keeki','Chokoleeti','Àwọn adùn míì','Gbogbo'],
  th: ['บิสกิต','ฮาลวา','เค้ก','ช็อกโกแลต','ขนมหวานอื่น ๆ','ทั้งหมด'],
  vi: ['Bánh quy','Halva','Bánh kem','Sô cô la','Món ngọt khác','Tất cả'],
  pl: ['Herbatniki','Chałwa','Ciasto','Czekolada','Inne słodycze','Wszystkie'],
  uk: ['Печиво','Халва','Торт','Шоколад','Інші солодощі','Усі'],
  fa: ['بیسکویت','حلوا','کیک','شکلات','شیرینی‌های دیگر','همه'],
  ms: ['Biskut','Halwa','Kek','Coklat','Manisan lain','Semua'],
  el: ['Μπισκότο','Χαλβάς','Κέικ','Σοκολάτα','Άλλα γλυκά','Όλα'],
  sv: ['Kex','Halva','Tårta','Choklad','Andra sötsaker','Alla'],
};

const translateSweetName = (value: string, language: string) => {
  if (!value) return value;
  const sweetCategory = String(value).normalize('NFKC').trim().toLocaleLowerCase();
  if (['all sweets', 'macmacaanka', 'vitamu vyote', 'كل الحلويات'].includes(sweetCategory)) {
    return ({ en: 'All Sweets', so: 'Macmacaanka', sw: 'Vitamu vyote', ar: 'كل الحلويات' } as Record<string, string>)[language] || 'All Sweets';
  }
  const normalizedLanguage = String(language || 'en').trim().toLowerCase();
  const terms = SWEET_TERM_TRANSLATIONS[normalizedLanguage] || SWEET_TERM_TRANSLATIONS.en;
  const normalizedValue = value.normalize('NFKC').trim().toLocaleLowerCase();

  // Match a known category regardless of the language in which it was saved
  // (for example, a Somali category saved in Supabase must display in English).
  for (const sourceTerms of Object.values(SWEET_TERM_TRANSLATIONS)) {
    const matchedIndex = sourceTerms.findIndex(term =>
      term.normalize('NFKC').trim().toLocaleLowerCase() === normalizedValue
    );
    if (matchedIndex >= 0) return terms[matchedIndex];
  }

  if (normalizedLanguage === 'so') return value;
  const replacements: [RegExp, number][] = [
    [/macmacaan(?:o)?\s+kale/gi, 4],
    [/other\s+sweets/gi, 4],
    [/shukulaato/gi, 3],
    [/chocolate/gi, 3],
    [/buskut/gi, 0],
    [/biscuit/gi, 0],
    [/xalwo/gi, 1],
    [/halwa/gi, 1],
    [/keeg/gi, 2],
    [/cake/gi, 2],
    [/dhammaan/gi, 5],
    [/all/gi, 5],
  ];
  let translated = value;
  replacements.forEach(([pattern, targetIndex]) => {
    translated = translated.replace(pattern, terms[targetIndex]);
  });
  return translated;
};

const currencyLabel = (currency: string, language = 'en') => {
  const labels: Record<string, Record<string, string>> = {
    KSh: { so: 'Shilin Kenya', en: 'Kenyan Shillings', sw: 'Shilingi ya Kenya', ar: 'شلن كيني' },
    USDT: { so: 'Doolarka dijitaalka ah (USDT)', en: 'Digital dollar (USDT)', sw: 'Dola ya kidijitali (USDT)', ar: 'دولار رقمي (USDT)' },
    SAR: { so: 'Riyaalka Sacuudiga', en: 'Saudi Riyal', sw: 'Riyal ya Saudia', ar: 'ريال سعودي' },
  };
  return labels[currency]?.[language] || currency;
};

const money = (amount: number, language = 'en') => {
  const locale = language === 'ar' ? 'ar-SA' : language === 'sw' ? 'sw-KE' : 'en-KE';
  return `${Number(amount || 0).toLocaleString(locale)} ${currencyLabel('KSh', language)}`;
};

const orderStatusLabel = (status: unknown, paymentStatus: unknown, language = 'en') => {
  const payment = String(paymentStatus || '').toLowerCase();
  const state = String(status || '').toLowerCase();
  const labels: Record<string, Record<string, string>> = {
    so: {"Withdraw to M-Pesa":"Lacagta la bax","When you tap Withdraw, Cyzora sends the money directly to your M-Pesa number. Your wallet is deducted after Cyzora confirms the payout.":"Markaad lacagta la baxdo, Cyzora waxay si toos ah ugu diraysaa lambarkaaga M-Pesa. Wallet-ka waxaa laga jarayaa marka Cyzora xaqiijiso.","Automatic M-Pesa payout":"Lacag-bixin M-Pesa oo toos ah","Cyzora checks the IMSIYA balance and fee first. The payout is marked complete only after M-Pesa confirms delivery.":"Cyzora waxay marka hore hubisaa hadhaaga IMSIYA iyo khidmadda. Lacag-bixinta waxaa la dhammaystiraa marka M-Pesa xaqiijiso gaarsiinta.","Cyzora fee:":"Khidmadda Cyzora:","Retry / check payout":"Dib u hubi / sii wad","Your request was saved. Check Wallet status; if it says Processing, do not submit it again.":"Codsiga waa la kaydiyey. Hubi xaaladda Wallet-ka; haddii uu yahay Processing, ha ku celin codsiga.","Cyzora confirmed the M-Pesa payout.":"Cyzora waxay xaqiijisay in lacagta M-Pesa la diray.","Payout sent to Cyzora and is processing. Your wallet is deducted only after Cyzora confirms delivery.":"Codsiga waxaa loo diray Cyzora waana la farsamaynayaa. Wallet-ka waxaa laga jarayaa marka Cyzora xaqiijiso gaarsiinta.","The payout is still being checked. Refresh your Wallet again.":"Lacag-bixinta weli waa la hubinayaa. Mar kale cusboonaysii Wallet-kaaga.","Cyzora confirmed the payout.":"Cyzora waxay xaqiijisay lacag-bixinta.","Cyzora is still processing the payout.":"Cyzora weli way farsamaynaysaa lacag-bixinta.","Could not check payout status.":"Xaaladda lacag-bixinta lama hubin karin.","Cyzora processing":"Cyzora ayaa farsamaynaysa","Pending":"Sugaya", unpaid: 'Lacagta lama xaqiijin', preparing: 'Dalabka waa la helay — waa la diyaarinayaa', shipped: 'Dalabka waa la diray', delivered: 'Dalabka waa la gaarsiiyey', cancelled: 'Dalabka waa la joojiyey', unknown: 'Xaalad lama hayo' },
    ar: {"Withdraw to M-Pesa":"اسحب عبر M-Pesa","When you tap Withdraw, Cyzora sends the money directly to your M-Pesa number. Your wallet is deducted after Cyzora confirms the payout.":"عند الضغط على السحب، ترسل Cyzora الأموال مباشرة إلى رقم M-Pesa الخاص بك. يُخصم المبلغ من محفظتك بعد تأكيد Cyzora.","Automatic M-Pesa payout":"تحويل تلقائي عبر M-Pesa","Cyzora checks the IMSIYA balance and fee first. The payout is marked complete only after M-Pesa confirms delivery.":"تتحقق Cyzora أولاً من رصيد IMSIYA والرسوم. ولا يُكتمل السحب إلا بعد تأكيد M-Pesa وصول الأموال.","Cyzora fee:":"رسوم Cyzora:","Retry / check payout":"إعادة المحاولة / التحقق من السحب","Your request was saved. Check Wallet status; if it says Processing, do not submit it again.":"تم حفظ طلبك. تحقق من حالة المحفظة؛ إذا ظهرت قيد المعالجة فلا ترسل الطلب مرة أخرى.","Cyzora confirmed the M-Pesa payout.":"أكدت Cyzora إرسال الأموال عبر M-Pesa.","Payout sent to Cyzora and is processing. Your wallet is deducted only after Cyzora confirms delivery.":"تم إرسال طلب السحب إلى Cyzora وهو قيد المعالجة. لن يُخصم المبلغ من محفظتك إلا بعد تأكيد وصوله.","The payout is still being checked. Refresh your Wallet again.":"لا يزال السحب قيد التحقق. حدّث محفظتك مرة أخرى.","Cyzora confirmed the payout.":"أكدت Cyzora عملية السحب.","Cyzora is still processing the payout.":"لا تزال Cyzora تعالج عملية السحب.","Could not check payout status.":"تعذر التحقق من حالة السحب.","Cyzora processing":"قيد المعالجة لدى Cyzora","Pending":"قيد الانتظار", unpaid: 'لم يتم تأكيد الدفع', preparing: 'تم استلام الطلب — جارٍ التجهيز', shipped: 'تم شحن الطلب', delivered: 'تم تسليم الطلب', cancelled: 'تم إلغاء الطلب', unknown: 'الحالة غير متاحة' },
    sw: {"Withdraw to M-Pesa":"Toa pesa kupitia M-Pesa","When you tap Withdraw, Cyzora sends the money directly to your M-Pesa number. Your wallet is deducted after Cyzora confirms the payout.":"Unapobonyeza Toa pesa, Cyzora hutuma pesa moja kwa moja kwa nambari yako ya M-Pesa. Salio la wallet hukatwa baada ya Cyzora kuthibitisha malipo.","Automatic M-Pesa payout":"Malipo ya M-Pesa ya moja kwa moja","Cyzora checks the IMSIYA balance and fee first. The payout is marked complete only after M-Pesa confirms delivery.":"Cyzora hukagua salio la IMSIYA na ada kwanza. Malipo hukamilishwa tu baada ya M-Pesa kuthibitisha kutumwa.","Cyzora fee:":"Ada ya Cyzora:","Retry / check payout":"Jaribu tena / angalia malipo","Your request was saved. Check Wallet status; if it says Processing, do not submit it again.":"Ombi lako limehifadhiwa. Angalia hali ya Wallet; ikiwa inaonyesha Inachakatwa, usitume ombi tena.","Cyzora confirmed the M-Pesa payout.":"Cyzora imethibitisha malipo ya M-Pesa.","Payout sent to Cyzora and is processing. Your wallet is deducted only after Cyzora confirms delivery.":"Ombi limetumwa kwa Cyzora na linachakatwa. Wallet itakatwa baada ya Cyzora kuthibitisha kutumwa.","The payout is still being checked. Refresh your Wallet again.":"Malipo bado yanakaguliwa. Onyesha upya Wallet yako tena.","Cyzora confirmed the payout.":"Cyzora imethibitisha malipo.","Cyzora is still processing the payout.":"Cyzora bado inachakata malipo.","Could not check payout status.":"Imeshindikana kuangalia hali ya malipo.","Cyzora processing":"Cyzora inachakata","Pending":"Inasubiri", unpaid: 'Malipo hayajathibitishwa', preparing: 'Agizo limepokelewa — linaandaliwa', shipped: 'Agizo limetumwa', delivered: 'Agizo limewasilishwa', cancelled: 'Agizo limeghairiwa', unknown: 'Hali haipatikani' },
  };
  const translated = labels[language];
  if (payment !== 'paid') return translated?.unpaid || 'Payment not verified';
  if (state === 'processing' || state === 'pending') return translated?.preparing || 'Order received — preparing';
  if (state === 'shipped' || state === 'in_transit' || state === 'in transit') return translated?.shipped || 'Order shipped';
  if (state === 'delivered' || state === 'completed') return translated?.delivered || 'Order delivered';
  if (state === 'cancelled' || state === 'canceled') return translated?.cancelled || 'Order cancelled';
  return state ? `Order status: ${state}` : (translated?.unknown || 'No status available');
};

const IMSIYA_LANGUAGES = [["en","🇬🇧","English"],["so","🇸🇴","Somali"],["ar","🇸🇦","العربية"],["sw","🇰🇪","Kiswahili"]] as const;

const PAYOUT_UI_TRANSLATIONS: Record<string, Record<string, string>> = {
  en: {},
  so: {
    "Ready to withdraw.": "Lacagta kuu bannaan.",
    "IMSIYA reviews your request before the money is sent to M-Pesa.": "Maamulka IMSIYA ayaa hubinaya codsigaaga ka hor inta aan lacagta M-Pesa laguugu dirin.",
    "Cyzora confirmed the payout was paid.": "Cyzora waxay xaqiijisay in lacagta la diray.",
    "Payout approved and sent to Cyzora for processing.": "Lacag-bixinta waa la ansixiyey waxaana loo diray Cyzora si ay u farsamayso.",
    "Could not approve the payout. Please review the request and try again.": "Lacag-bixinta lama ansixin karin. Fadlan hubi codsiga oo mar kale isku day."
  },
  sw: {
    "Ready to withdraw.": "Pesa inayoweza kutolewa.",
    "IMSIYA reviews your request before the money is sent to M-Pesa.": "IMSIYA hukagua ombi lako kabla ya pesa kutumwa kwa M-Pesa.",
    "Cyzora confirmed the payout was paid.": "Cyzora imethibitisha kuwa pesa zimetumwa.",
    "Payout approved and sent to Cyzora for processing.": "Malipo yameidhinishwa na kutumwa kwa Cyzora ili yashughulikiwe.",
    "Could not approve the payout. Please review the request and try again.": "Malipo hayakuweza kuidhinishwa. Tafadhali kagua ombi na ujaribu tena."
  },
  ar: {
    "Ready to withdraw.": "المبلغ المتاح للسحب.",
    "IMSIYA reviews your request before the money is sent to M-Pesa.": "تراجع IMSIYA طلبك قبل إرسال الأموال إلى M-Pesa.",
    "Cyzora confirmed the payout was paid.": "أكدت Cyzora إرسال المبلغ.",
    "Payout approved and sent to Cyzora for processing.": "تمت الموافقة على السحب وإرساله إلى Cyzora للمعالجة.",
    "Could not approve the payout. Please review the request and try again.": "تعذرت الموافقة على السحب. يُرجى مراجعة الطلب والمحاولة مرة أخرى."
  }
};


// Core IMSIYA interface translations. Keys are kept in English so product data is not altered.
const SHOP_WALLET_TRANSLATIONS: Record<string, Record<string, string>> = {
  so: {"My Wallet":"Boorsadayda","YOUR SALES BALANCE":"HADHAAGA IIBKAAGA","You keep 100% of your verified sales.":"Waxaad haysanaysaa 100% iibkaaga la xaqiijiyey.","Refresh wallet":"Cusboonaysii boorsada","Activity":"Dhaqdhaqaaq","Transaction history":"Taariikhda macaamillada","No activity yet":"Weli wax dhaqdhaqaaq ah ma jiro","Verified sales will appear here.":"Iibka la xaqiijiyey halkan ayuu ka muuqan doonaa.","Request a payout":"Codso lacag-bixin","Amount (KSh)":"Qaddarka (KSh)","Payout method":"Habka lacag-bixinta","M-Pesa email":"Iimaylka M-Pesa","Submit request":"Gudbi codsiga","My Requests":"Codsiyadayda","Awaiting review":"Dib-u-eegis sugaya","My Shop":"Dukaankayga","Manage your shop and the products you sell.":"Maamul dukaankaaga iyo alaabta aad iibiso.","Shop Details":"Faahfaahinta dukaanka","Shop Name":"Magaca dukaanka","Shop Description":"Sharaxaadda dukaanka","Save Shop Details":"Kaydi faahfaahinta dukaanka","Shop subscription":"Is-diiwaangelinta dukaanka","Shop Orders":"Dalabyada dukaanka","My Products":"Alaabtayda","No products yet":"Weli alaab ma jirto","Add Product":"Ku dar alaab","Product Name":"Magaca alaabta","Price (KSh)":"Qiimaha (KSh)","Stock Quantity":"Tirada kaydka","Product Image":"Sawirka alaabta","Product Category":"Qaybta alaabta","Refresh Products":"Cusboonaysii alaabta","Add a New Product":"Ku dar alaab cusub","Edit Product":"Wax ka beddel alaabta","Details":"Faahfaahin","Stock:":"Kaydka:","Out of stock":"Waa dhammaaday","Confirm payment":"Xaqiiji lacag-bixinta","Continue to M-Pesa":"U gudub M-Pesa","Cancel":"Jooji","Last updated:":"Markii ugu dambaysay:","Sale":"Iib","Transaction":"Macaamil","Sales payment":"Lacagta iibka","No payout requests yet":"Weli ma jiraan codsiyo lacag-qaadasho","Paid":"La bixiyey","Rejected":"La diiday","Processing":"Waa la farsamaynayaa","My Shop Orders":"Dalabyada dukaankayga","Refresh orders":"Cusboonaysii dalabyada","No shop product orders yet.":"Weli ma jiraan dalabyo alaab dukaan.","Quantity:":"Tirada:","Price:":"Qiimaha:","Order total:":"Wadarta dalabka:","Payment:":"Lacag-bixin:","Method:":"Habka:","You have no orders yet.":"Weli wax dalab ah ma lihid.","Forgot Password?":"Ma illowday furaha sirta?","Sign Up":"Isdiiwaangeli","Sign Out":"Ka bax","You have not added any favorites yet.":"Weli wax aad jeceshahay kuma darin.","Product not found.":"Alaabta lama helin.","Your Cart":"Dambiishayda","Not enough stock available.":"Kayd ku filan ma jiro.","Payment Method":"Habka lacag-bixinta","Secure Payment":"Lacag-bixin ammaan ah","Your payment is secure and encrypted.":"Lacag-bixintaadu waa ammaan oo waa la sirgeliyaa.","Clear cart":"Faaruqi gaariga","Seller Applications":"Codsiyada iibiyeyaasha","Awaiting approval:":"Ansixin sugaya:","There are no applications awaiting approval.":"Ma jiraan codsiyo ansixin sugaya.","Approve this seller":"Ansixi iibiyahan","Admin Overview":"Guudmarka maamulka","Customer Orders":"Dalabyada macaamiisha","No orders yet.":"Weli dalabyo ma jiraan","Start preparing":"Bilow diyaarinta","Ship order":"Dir dalabka","Confirm delivery":"Xaqiiji gaarsiinta","Shop Subscriptions ($5/month)":"Rukhsadaha dukaanka ($5/bishii)","No subscriptions have been recorded yet.":"Weli rukhsado lama diiwaangelin.","Seller Payout Requests":"Codsiyada lacag-qaadashada iibiyaha","Reject request":"Diid codsiga","Seller Wallet Activity":"Dhaqdhaqaaqa boorsada iibiyaha","No wallet activity yet.":"Weli dhaqdhaqaaq boorso ma jiro.","SHOP STATUS":"XAALADDA DUKAANKA","Pay $5 monthly — M-Pesa":"Ku bixi $5 bishii — M-Pesa","View Sales Orders":"Eeg dalabyada iibka","Add your first product so customers can discover it.":"Ku dar alaabtaada koowaad si macaamiishu u arkaan.","Sweet Name":"Magaca macmacaanka","Could not load products.":"Alaabta lama soo rari karin.","Could not load applications.":"Codsiyada lama soo rari karin.","Seller approved. The shop will open after the $5 subscription is verified.":"Iibiyaha waa la ansixiyey. Dukaanku wuu furmi doonaa marka la xaqiijiyo rukhsadda $5.","Approval failed.":"Ansixintu way fashilantay.","Only an administrator can change the order status.":"Kaliya maamule ayaa beddeli kara xaaladda dalabka.","Order not found or you are not allowed to change its status.":"Dalabka lama helin ama xaq uma lihid inaad xaaladdiisa beddesho.","Order status updated.":"Xaaladda dalabka waa la cusboonaysiiyey.","Could not update order status.":"Lama cusboonaysiin karin xaaladda dalabka.","Could not load shop products.":"Alaabta dukaanka lama soo rari karin.","Please allow IMSIYA to access photos on your phone.":"Fadlan u oggolow IMSIYA inay gasho sawirrada taleefankaaga.","Could not select the image.":"Sawirka lama dooran karin.","Delete product":"Tirtir alaabta","Are you sure you want to delete this product?":"Ma hubtaa inaad tirtirayso alaabtan?","Yes, delete":"Haa, tirtir","Product deleted.":"Alaabta waa la tirtiray.","Could not delete product.":"Alaabta lama tirtiri karin.","Could not load wallet.":"Boorsada lama soo rari karin.","Enter a valid amount.":"Geli qaddar sax ah.","Enter your M-Pesa email.":"Geli iimaylkaaga M-Pesa.","Payout request submitted. An administrator will review it and send it through M-Pesa. Your wallet is deducted only after M-Pesa confirms success.":"Codsiga lacag-bixinta waa la gudbiyey. Maamuluhu wuu dib u eegayaa, kadibna M-Pesa ayuu lacagta ku dirayaa. Wallet-ka waxaa laga jarayaa kaliya marka M-Pesa xaqiijiyo.","Could not submit payout request.":"Codsiga lacag-bixinta lama gudbin karin.","The request was marked as paid.":"Codsiga waxaa loo calaamadeeyey in la bixiyey.","The request was rejected.":"Codsiga waa la diiday.","Could not update request status.":"Xaaladda codsiga lama cusboonaysiin karin.","Could not load shop.":"Dukaanka lama soo rari karin.","M-Pesa returned approval. Final verification is handled by the M-Pesa webhook; the shop opens after the $5 payment is verified.":"M-Pesa wuu aqbalay codsiga. Xaqiijinta kama dambaysta ah waxaa sameeya M-Pesa webhook; dukaanku wuu furmaa marka lacagta $5 la xaqiijiyo.","M-Pesa did not return an order ID. Please contact us before trying to pay again.":"M-Pesa ma soo celin aqoonsiga dalabka. Fadlan nala soo xiriir ka hor intaadan mar kale isku dayin lacag-bixinta.","M-Pesa payment was not verified.":"Lacag-bixinta M-Pesa lama xaqiijin.","M-Pesa payment verified. Your order is being prepared.":"Lacag-bixinta M-Pesa waa la xaqiijiyey. Dalabkaaga waa la diyaarinayaa.","M-Pesa payment could not be verified. Do not pay again until the status has been checked.":"Lacag-bixinta M-Pesa lama xaqiijin karin. Ha bixin mar kale ilaa xaaladda la hubiyo.","Order payment was cancelled. No money was charged.":"Lacag-bixinta dalabka waa la joojiyey. Wax lacag ah lagama jarin.","Payment was cancelled. Your shop is not open yet.":"Lacag-bixinta waa la joojiyey. Dukaankaagu weli ma furna.","Could not verify the link.":"Xiriirka lama xaqiijin karin.","Please enter your full name.":"Fadlan geli magacaaga oo buuxa.","Enter your email and password.":"Geli iimaylkaaga iyo furaha sirta ah.","The email address is invalid. Please check it.":"Cinwaanka iimaylku sax ma aha. Fadlan hubi.","Password must be at least 8 characters.":"Furaha sirta ahi waa inuu ka koobnaadaa ugu yaraan 8 xaraf.","Account could not be created. Please try again.":"Akawnka lama samayn karin. Fadlan mar kale isku day.","Registration accepted. Verify your email using the link we sent. Check Spam/Junk too.":"Isdiiwaangelinta waa la aqbalay. Ku xaqiiji iimaylka xiriirka aan kuu dirnay. Sidoo kale hubi Spam/Junk.","Your account has been created. Welcome to IMSIYA!":"Akawnkaaga waa la sameeyey. Ku soo dhawoow IMSIYA!","Sign-in did not complete. Please try again.":"Gelitaanku ma dhammaystirmin. Fadlan mar kale isku day.","Registration could not finish because the email verification server has an issue. The administrator must fix Supabase SMTP settings.":"Isdiiwaangelintu ma dhammaystirmi karto sababtoo ah server-ka xaqiijinta iimaylka ayaa cilad leh. Maamuluhu waa inuu hagaajiyaa dejinta Supabase SMTP.","Sign-in failed. Check your details and try again.":"Gelitaanku wuu fashilmay. Hubi xogtaada oo mar kale isku day.","Something went wrong. Please try again.":"Waxbaa khaldamay. Fadlan mar kale isku day.","This product is currently unavailable.":"Alaabtan hadda lama heli karo.","The quantity cannot exceed the available stock.":"Tirada aad dalbatay kama badnaan karto kaydka la hayo.","Product added to cart.":"Alaabta waxaa lagu daray gaariga wax iibsiga.","Please sign in first.":"Fadlan marka hore gal akoonkaaga.","Enter your shop name.":"Geli magaca dukaankaaga.","Shop application saved. Pay $5 per month to open the shop; an administrator will verify the payment.":"Codsiga dukaanka waa la kaydiyey. Bixi $5 bishii si dukaanku u furmo; maamule ayaa xaqiijin doona lacag-bixinta.","Could not save shop details.":"Faahfaahinta dukaanka lama kaydin karin.","Only the Super Admin can set up the M-Pesa plan.":"Kaliya Super Admin ayaa dejin kara qorshaha M-Pesa.","M-Pesa LIVE plan could not be verified.":"Qorshaha M-Pesa LIVE lama xaqiijin karin.","M-Pesa LIVE plan for $5/month has been set up and verified. No subscription was started and no payment was charged.":"Qorshaha M-Pesa LIVE ee $5/bishii waa la dejiyey waana la xaqiijiyey. Rukhsad lama bilaabin, lacagna lama qaadin.","M-Pesa plan setup failed.":"Dejinta qorshaha M-Pesa way fashilantay.","Please create your shop first.":"Fadlan marka hore samee dukaankaaga.","M-Pesa did not return a subscription link.":"M-Pesa ma soo celin xiriirka rukhsadda.","Could not start payment.":"Lacag-bixinta lama bilaabi karin.","Your shop is not active yet. Wait for payment verification and administrator approval.":"Dukaankaagu weli ma shaqaynayo. Sug xaqiijinta lacag-bixinta iyo ansixinta maamulka.","Enter the product name and price.":"Geli magaca alaabta iyo qiimaheeda.","The product price is invalid.":"Qiimaha alaabtu sax ma aha.","The product quantity is invalid.":"Tirada alaabtu sax ma aha.","Product category not found. Check the categories in Supabase.":"Qaybta alaabta lama helin. Hubi qaybaha ku jira Supabase.","Could not read the image from your phone.":"Sawirka lagama akhrin karin taleefankaaga.","Product updated.":"Alaabta waa la cusboonaysiiyey.","Product added to your shop.":"Alaabta waxaa lagu daray dukaankaaga.","Could not add the product.":"Alaabta lama dari karin.","Product total: KES ":"Wadarta alaabta: KES ","M-Pesa amount: USD ":"Qaddarka M-Pesa: USD ","Could not load orders.":"Dalabyada lama soo rari karin.","Could not load seller orders.":"Dalabyada iibiyaha lama soo rari karin.","IMSIYA SELLER":"IIBIYAHA IMSIYA","← My Shop":"← Dukaankayga","Order:":"Dalab:","An administrator reviews your request and sends the payout through M-Pesa. Your wallet is deducted only after M-Pesa confirms success.":"Maamulaha IMSIYA ayaa dib u eegaya codsigaaga, kadibna M-Pesa ayuu lacagta ku dirayaa. Wallet-ka waxaa laga jarayaa kaliya marka M-Pesa xaqiijiyo.","Example: 1,000":"Tusaale: 1,000","Your payout will be sent to your M-Pesa email.":"Lacagtaada waxaa laguugu diri doonaa iimaylkaaga M-Pesa.","M-Pesa Payout":"Lacag-bixinta M-Pesa","IMSIYA will review the request. It will be marked as paid only after M-Pesa confirms the transfer.":"IMSIYA ayaa dib u eegi doonta codsiga. Waxaa loo calaamadayn doonaa in la bixiyey kaliya marka M-Pesa xaqiijiso wareejinta.","Your submitted requests will appear here.":"Codsiyada aad gudbisay halkan ayay ka muuqan doonaan.","Status:":"Xaalad:","← Back to Shop":"← Ku noqo dukaanka","IMSIYA Product":"Alaabta IMSIYA","← Back to Profile":"← Ku noqo astaanta","Create an account to buy and sell sweets.":"Samee akoon si aad u iibsato una iibiso macmacaanka.","Sign in to continue shopping.":"Gal si aad u sii wadato wax iibsiga.","Enter your email address first.":"Marka hore geli cinwaanka iimaylkaaga.","If the email is valid, a password reset link has been sent.":"Haddii iimaylku sax yahay, xiriirka dib-u-dejinta furaha sirta waa la diray.","Don't have an account?":"Akoon ma lihid?","IMSIYA Customer":"Macmiilka IMSIYA","Account Details":"Faahfaahinta akoonka","Email:":"Iimayl:","Account type: ":"Nooca akoonka: ","Language":"Luqadda","My Shop and Seller Account":"Dukaankayga iyo akoonka iibiyaha","Seller Wallet":"Boorsada iibiyaha","My Cart":"Dambiishayda wax iibsiga","← Back to Home":"← Ku noqo bogga hore","← Back to Products":"← Ku noqo alaabta","No additional description has been added yet.":"Weli sharaxaad dheeraad ah laguma darin.","Pay Now with M-Pesa":"Hadda ku bixi M-Pesa","IMSIYA Admin":"Maamulka IMSIYA","M-Pesa LIVE — $5/month":"M-Pesa LIVE — $5/bishii","Set up and verify the product and billing plan. This will not start a subscription or charge money.":"Deji oo xaqiiji badeecadda iyo qorshaha biil-bixinta. Tani ma bilaabayso rukhsad mana qaadayso lacag.","Set up M-Pesa LIVE Plan":"Deji qorshaha M-Pesa LIVE","No description provided":"Sharaxaad lama bixin","Note: approving a seller does not activate the shop until the $5 subscription payment is verified.":"Fiiro gaar ah: ansixinta iibiyuhu ma hawlgelinayso dukaanka ilaa la xaqiijiyo lacagta rukhsadda $5.","Orders:":"Dalabyo:","most recent":"kii ugu dambeeyey","Not specified":"Lama cayimin","This order has been delivered.":"Dalabkan waa la gaarsiiyey.","Started:":"Bilaabmay:","Expires:":"Dhacaya:","No payout requests yet.":"Weli ma jiraan codsiyo lacag-qaadasho.","Use the button below to send this approved payout through M-Pesa. The wallet is deducted only after M-Pesa confirms success.":"Isticmaal badhanka hoose si aad codsigan la ansixiyey ugu dirto M-Pesa. Wallet-ka waxaa laga jarayaa kaliya marka M-Pesa xaqiijiyo guusha.","Payout account:":"Akawnka lacag-qaadashada:","Confirm: M-Pesa transfer sent":"Xaqiiji: lacagta M-Pesa waa la diray","No details provided":"Faahfaahin lama bixin","Loading your shop...":"Dukaankaaga waa la soo rarayaa...","Information customers will see.":"Macluumaadka ay macaamiishu arki doonaan.","Example: IMSIYA Sweets":"Tusaale: Macmacaanka IMSIYA","Tell customers about your shop...":"U sheeg macaamiisha wax ku saabsan dukaankaaga...","● Open":"● Furan","● Pending":"● Sugaya","USD / month":"USD / bishii","↻  Check Shop Status":"↻  Hubi xaaladda dukaanka","Track customer purchases and sales orders.":"La soco iibka macaamiisha iyo dalabyada iibka.","Manage the sweets you are selling.":"Maamul macmacaanka aad iibinayso.","Enter the details of your product.":"Geli faahfaahinta alaabtaada.","Describe the product":"Sharax alaabta","＋  Choose a Photo":"＋  Dooro sawir","JPG, PNG or WEBP image; up to 5 MB.":"Sawir JPG, PNG ama WEBP ah; ugu badnaan 5 MB.","Or enter an image URL (https://...)":"Ama geli xiriirka sawirka (https://...)","Sweetness for Everyone":"Macaan qof walba","Admin":"Maamule"},
  ar: {"My Wallet":"محفظتي","YOUR SALES BALANCE":"رصيد مبيعاتك","You keep 100% of your verified sales.":"تحتفظ بنسبة 100٪ من مبيعاتك المؤكدة.","Refresh wallet":"تحديث المحفظة","Activity":"النشاط","Transaction history":"سجل المعاملات","No activity yet":"لا يوجد نشاط بعد","Verified sales will appear here.":"ستظهر المبيعات المؤكدة هنا.","Request a payout":"طلب سحب","Amount (KSh)":"المبلغ (KSh)","Payout method":"طريقة السحب","M-Pesa email":"بريد M-Pesa","Submit request":"إرسال الطلب","My Requests":"طلباتي","Awaiting review":"بانتظار المراجعة","My Shop":"متجري","Manage your shop and the products you sell.":"أدر متجرك والمنتجات التي تبيعها.","Shop Details":"تفاصيل المتجر","Shop Name":"اسم المتجر","Shop Description":"وصف المتجر","Save Shop Details":"حفظ تفاصيل المتجر","Shop subscription":"اشتراك المتجر","Shop Orders":"طلبات المتجر","My Products":"منتجاتي","No products yet":"لا توجد منتجات بعد","Add Product":"إضافة منتج","Product Name":"اسم المنتج","Price (KSh)":"السعر (KSh)","Stock Quantity":"كمية المخزون","Product Image":"صورة المنتج","Product Category":"فئة المنتج","Refresh Products":"تحديث المنتجات","Add a New Product":"إضافة منتج جديد","Edit Product":"تعديل المنتج","Details":"التفاصيل","Stock:":"المخزون:","Out of stock":"نفد المخزون","Confirm payment":"تأكيد الدفع","Continue to M-Pesa":"المتابعة إلى M-Pesa","Cancel":"إلغاء","Last updated:":"آخر تحديث:","Sale":"بيع","Transaction":"معاملة","Sales payment":"دفعة المبيعات","No payout requests yet":"لا توجد طلبات سحب بعد","Paid":"مدفوع","Rejected":"مرفوض","Processing":"قيد المعالجة","My Shop Orders":"طلبات متجري","Refresh orders":"تحديث الطلبات","No shop product orders yet.":"لا توجد طلبات لمنتجات المتجر بعد","Quantity:":"الكمية:","Price:":"السعر:","Order total:":"إجمالي الطلب:","Payment:":"الدفع:","Method:":"الطريقة:","You have no orders yet.":"ليس لديك طلبات بعد","Forgot Password?":"هل نسيت كلمة المرور؟","Sign Up":"إنشاء حساب","Sign Out":"تسجيل الخروج","You have not added any favorites yet.":"لم تضف أي مفضلات بعد","Product not found.":"لم يتم العثور على المنتج","Your Cart":"سلة التسوق","Not enough stock available.":"المخزون غير كافٍ","Payment Method":"طريقة الدفع","Secure Payment":"دفع آمن","Your payment is secure and encrypted.":"دفعتك آمنة ومشفرة","Clear cart":"إفراغ السلة","Seller Applications":"طلبات البائعين","Awaiting approval:":"بانتظار الموافقة:","There are no applications awaiting approval.":"لا توجد طلبات بانتظار الموافقة","Approve this seller":"الموافقة على هذا البائع","Admin Overview":"نظرة عامة للإدارة","Customer Orders":"طلبات العملاء","No orders yet.":"لا توجد طلبات بعد","Start preparing":"بدء التجهيز","Ship order":"شحن الطلب","Confirm delivery":"تأكيد التسليم","Shop Subscriptions ($5/month)":"اشتراكات المتجر (20 دولارًا شهريًا)","No subscriptions have been recorded yet.":"لم يتم تسجيل اشتراكات بعد","Seller Payout Requests":"طلبات سحب البائعين","Reject request":"رفض الطلب","Seller Wallet Activity":"نشاط محفظة البائع","No wallet activity yet.":"لا يوجد نشاط للمحفظة بعد","SHOP STATUS":"حالة المتجر","Pay $5 monthly — M-Pesa":"ادفع 20 دولارًا شهريًا — M-Pesa","View Sales Orders":"عرض طلبات المبيعات","Add your first product so customers can discover it.":"أضف منتجك الأول ليتمكن العملاء من اكتشافه","Sweet Name":"اسم الحلوى","Could not load products.":"تعذر تحميل المنتجات.","Could not load applications.":"تعذر تحميل الطلبات.","Seller approved. The shop will open after the $5 subscription is verified.":"تمت الموافقة على البائع. سيفتح المتجر بعد التحقق من اشتراك 20 دولارًا.","Approval failed.":"فشلت الموافقة.","Only an administrator can change the order status.":"يمكن للمسؤول فقط تغيير حالة الطلب.","Order not found or you are not allowed to change its status.":"لم يتم العثور على الطلب أو ليس لديك إذن لتغيير حالته.","Order status updated.":"تم تحديث حالة الطلب.","Could not update order status.":"تعذر تحديث حالة الطلب.","Could not load shop products.":"تعذر تحميل منتجات المتجر.","Please allow IMSIYA to access photos on your phone.":"يرجى السماح لـ IMSIYA بالوصول إلى الصور على هاتفك.","Could not select the image.":"تعذر اختيار الصورة.","Delete product":"حذف المنتج","Are you sure you want to delete this product?":"هل أنت متأكد أنك تريد حذف هذا المنتج؟","Yes, delete":"نعم، احذف","Product deleted.":"تم حذف المنتج.","Could not delete product.":"تعذر حذف المنتج.","Could not load wallet.":"تعذر تحميل المحفظة.","Enter a valid amount.":"أدخل مبلغًا صحيحًا.","Enter your M-Pesa email.":"أدخل بريد M-Pesa الإلكتروني.","Payout request submitted. An administrator will review it and send it through M-Pesa. Your wallet is deducted only after M-Pesa confirms success.":"تم إرسال طلب السحب. سيراجعه الفريق ويعالج الدفع يدويًا.","Could not submit payout request.":"تعذر إرسال طلب السحب.","The request was marked as paid.":"تم تحديد الطلب على أنه مدفوع.","The request was rejected.":"تم رفض الطلب.","Could not update request status.":"تعذر تحديث حالة الطلب.","Could not load shop.":"تعذر تحميل المتجر.","M-Pesa returned approval. Final verification is handled by the M-Pesa webhook; the shop opens after the $5 payment is verified.":"وافق M-Pesa على الطلب. تتم عملية التحقق النهائية عبر إشعار M-Pesa؛ ويفتح المتجر بعد تأكيد دفع 20 دولارًا.","M-Pesa did not return an order ID. Please contact us before trying to pay again.":"لم يُرجع M-Pesa رقم الطلب. يرجى التواصل معنا قبل محاولة الدفع مرة أخرى.","M-Pesa payment was not verified.":"لم يتم التحقق من دفعة M-Pesa.","M-Pesa payment verified. Your order is being prepared.":"تم التحقق من دفعة M-Pesa. يجري تجهيز طلبك.","M-Pesa payment could not be verified. Do not pay again until the status has been checked.":"تعذر التحقق من دفعة M-Pesa. لا تدفع مرة أخرى قبل التحقق من الحالة.","Order payment was cancelled. No money was charged.":"تم إلغاء دفع الطلب. لم يتم خصم أي أموال.","Payment was cancelled. Your shop is not open yet.":"تم إلغاء الدفع. متجرك لم يُفتح بعد.","Could not verify the link.":"تعذر التحقق من الرابط.","Please enter your full name.":"يرجى إدخال اسمك الكامل.","Enter your email and password.":"أدخل بريدك الإلكتروني وكلمة المرور.","The email address is invalid. Please check it.":"عنوان البريد الإلكتروني غير صالح. يرجى التحقق منه.","Password must be at least 8 characters.":"يجب ألا تقل كلمة المرور عن 8 أحرف.","Account could not be created. Please try again.":"تعذر إنشاء الحساب. يرجى المحاولة مرة أخرى.","Registration accepted. Verify your email using the link we sent. Check Spam/Junk too.":"تم قبول التسجيل. تحقق من بريدك عبر الرابط الذي أرسلناه. تحقق أيضًا من مجلد الرسائل غير المرغوب فيها.","Your account has been created. Welcome to IMSIYA!":"تم إنشاء حسابك. مرحبًا بك في IMSIYA!","Sign-in did not complete. Please try again.":"لم تكتمل عملية تسجيل الدخول. يرجى المحاولة مرة أخرى.","Registration could not finish because the email verification server has an issue. The administrator must fix Supabase SMTP settings.":"تعذر إكمال التسجيل بسبب مشكلة في خادم التحقق من البريد الإلكتروني. يجب على المسؤول إصلاح إعدادات Supabase SMTP.","Sign-in failed. Check your details and try again.":"فشل تسجيل الدخول. تحقق من بياناتك وحاول مرة أخرى.","Something went wrong. Please try again.":"حدث خطأ ما. يرجى المحاولة مرة أخرى.","This product is currently unavailable.":"هذا المنتج غير متاح حاليًا.","The quantity cannot exceed the available stock.":"لا يمكن أن تتجاوز الكمية المخزون المتاح.","Product added to cart.":"تمت إضافة المنتج إلى سلة التسوق.","Please sign in first.":"يرجى تسجيل الدخول أولًا.","Enter your shop name.":"أدخل اسم متجرك.","Shop application saved. Pay $5 per month to open the shop; an administrator will verify the payment.":"تم حفظ طلب المتجر. ادفع 20 دولارًا شهريًا لفتح المتجر؛ وسيتحقق المسؤول من الدفع.","Could not save shop details.":"تعذر حفظ تفاصيل المتجر.","Only the Super Admin can set up the M-Pesa plan.":"يمكن للمسؤول الأعلى فقط إعداد خطة M-Pesa.","M-Pesa LIVE plan could not be verified.":"تعذر التحقق من خطة M-Pesa LIVE.","M-Pesa LIVE plan for $5/month has been set up and verified. No subscription was started and no payment was charged.":"تم إعداد خطة M-Pesa LIVE بقيمة 20 دولارًا شهريًا والتحقق منها. لم يبدأ أي اشتراك ولم يتم تحصيل أي مبلغ.","M-Pesa plan setup failed.":"فشل إعداد خطة M-Pesa.","Please create your shop first.":"يرجى إنشاء متجرك أولًا.","M-Pesa did not return a subscription link.":"لم يُرجع M-Pesa رابط الاشتراك.","Could not start payment.":"تعذر بدء الدفع.","Your shop is not active yet. Wait for payment verification and administrator approval.":"متجرك غير نشط بعد. انتظر التحقق من الدفع وموافقة المسؤول.","Enter the product name and price.":"أدخل اسم المنتج وسعره.","The product price is invalid.":"سعر المنتج غير صالح.","The product quantity is invalid.":"كمية المنتج غير صالحة.","Product category not found. Check the categories in Supabase.":"لم يتم العثور على فئة المنتج. تحقق من الفئات في Supabase.","Could not read the image from your phone.":"تعذرت قراءة الصورة من هاتفك.","Product updated.":"تم تحديث المنتج.","Product added to your shop.":"تمت إضافة المنتج إلى متجرك.","Could not add the product.":"تعذرت إضافة المنتج.","Product total: KES ":"إجمالي المنتج: KES ","M-Pesa amount: USD ":"مبلغ M-Pesa: USD ","Could not load orders.":"تعذر تحميل الطلبات.","Could not load seller orders.":"تعذر تحميل طلبات البائع.","IMSIYA SELLER":"بائع IMSIYA","← My Shop":"← متجري","Order:":"الطلب:","An administrator reviews your request and sends the payout through M-Pesa. Your wallet is deducted only after M-Pesa confirms success.":"سيراجع فريق IMSIYA طلبك. لم يتم إرسال الدفعة تلقائيًا حتى الآن.","Example: 1,000":"مثال: 1,000","Your payout will be sent to your M-Pesa email.":"سيتم إرسال مستحقاتك إلى بريد M-Pesa الإلكتروني.","M-Pesa Payout":"دفعة M-Pesa","IMSIYA will review the request. It will be marked as paid only after M-Pesa confirms the transfer.":"سيراجع IMSIYA الطلب. ولن يتم وضع علامة مدفوع إلا بعد أن يؤكد M-Pesa التحويل.","Your submitted requests will appear here.":"ستظهر طلباتك المقدمة هنا.","Status:":"الحالة:","← Back to Shop":"← العودة إلى المتجر","IMSIYA Product":"منتج IMSIYA","← Back to Profile":"← العودة إلى الملف الشخصي","Create an account to buy and sell sweets.":"أنشئ حسابًا لشراء الحلويات وبيعها.","Sign in to continue shopping.":"سجّل الدخول لمتابعة التسوق.","Enter your email address first.":"أدخل عنوان بريدك الإلكتروني أولًا.","If the email is valid, a password reset link has been sent.":"إذا كان البريد الإلكتروني صالحًا، فسيتم إرسال رابط إعادة تعيين كلمة المرور.","Don't have an account?":"ليس لديك حساب؟","IMSIYA Customer":"عميل IMSIYA","Account Details":"تفاصيل الحساب","Email:":"البريد الإلكتروني:","Account type: ":"نوع الحساب: ","Language":"اللغة","My Shop and Seller Account":"متجري وحساب البائع","Seller Wallet":"محفظة البائع","My Cart":"سلة التسوق","← Back to Home":"← العودة إلى الصفحة الرئيسية","← Back to Products":"← العودة إلى المنتجات","No additional description has been added yet.":"لم تتم إضافة وصف إضافي بعد.","Pay Now with M-Pesa":"ادفع الآن عبر M-Pesa","IMSIYA Admin":"إدارة IMSIYA","M-Pesa LIVE — $5/month":"M-Pesa LIVE — 20 دولارًا شهريًا","Set up and verify the product and billing plan. This will not start a subscription or charge money.":"أعد المنتج وخطة الفوترة وتحقق منهما. لن يؤدي ذلك إلى بدء اشتراك أو تحصيل أي أموال.","Set up M-Pesa LIVE Plan":"إعداد خطة M-Pesa LIVE","No description provided":"لا يوجد وصف مقدم","Note: approving a seller does not activate the shop until the $5 subscription payment is verified.":"ملاحظة: الموافقة على البائع لا تفعّل المتجر حتى يتم التحقق من دفع اشتراك 20 دولارًا.","Orders:":"الطلبات:","most recent":"الأحدث","Not specified":"غير محدد","This order has been delivered.":"تم تسليم هذا الطلب.","Started:":"بدأ:","Expires:":"ينتهي:","No payout requests yet.":"لا توجد طلبات سحب بعد.","Use the button below to send this approved payout through M-Pesa. The wallet is deducted only after M-Pesa confirms success.":"مهم: أرسل الأموال عبر M-Pesa أولًا؛ فالزر أدناه يسجل فقط عملية تحويل قمت بها بالفعل.","Payout account:":"حساب استلام الأموال:","Confirm: M-Pesa transfer sent":"تأكيد: تم إرسال تحويل M-Pesa","No details provided":"لا توجد تفاصيل مقدمة","Loading your shop...":"جارٍ تحميل متجرك...","Information customers will see.":"المعلومات التي سيطلع عليها العملاء.","Example: IMSIYA Sweets":"مثال: حلويات IMSIYA","Tell customers about your shop...":"أخبر العملاء عن متجرك...","● Open":"● مفتوح","● Pending":"● قيد الانتظار","USD / month":"دولار أمريكي / شهريًا","↻  Check Shop Status":"↻  التحقق من حالة المتجر","Track customer purchases and sales orders.":"تتبع مشتريات العملاء وطلبات المبيعات.","Manage the sweets you are selling.":"أدر الحلويات التي تبيعها.","Enter the details of your product.":"أدخل تفاصيل منتجك.","Describe the product":"صف المنتج","＋  Choose a Photo":"＋  اختر صورة","JPG, PNG or WEBP image; up to 5 MB.":"صورة JPG أو PNG أو WEBP؛ بحد أقصى 5 ميجابايت.","Or enter an image URL (https://...)":"أو أدخل رابط الصورة (https://...)","Sweetness for Everyone":"حلاوة للجميع","Admin":"المسؤول"},
  sw: {"My Wallet":"Pochi yangu","YOUR SALES BALANCE":"SALIO LA MAUZO YAKO","You keep 100% of your verified sales.":"Unabaki na 100% ya mauzo yako yaliyothibitishwa.","Refresh wallet":"Onyesha upya pochi","Activity":"Shughuli","Transaction history":"Historia ya miamala","No activity yet":"Bado hakuna shughuli","Verified sales will appear here.":"Mauzo yaliyothibitishwa yataonekana hapa.","Request a payout":"Omba malipo","Amount (KSh)":"Kiasi (KSh)","Payout method":"Njia ya malipo","M-Pesa email":"Barua pepe ya M-Pesa","Submit request":"Tuma ombi","My Requests":"Maombi yangu","Awaiting review":"Inasubiri ukaguzi","My Shop":"Duka langu","Manage your shop and the products you sell.":"Dhibiti duka lako na bidhaa unazouza.","Shop Details":"Maelezo ya duka","Shop Name":"Jina la duka","Shop Description":"Maelezo ya duka","Save Shop Details":"Hifadhi maelezo ya duka","Shop subscription":"Usajili wa duka","Shop Orders":"Maagizo ya duka","My Products":"Bidhaa zangu","No products yet":"Bado hakuna bidhaa","Add Product":"Ongeza bidhaa","Product Name":"Jina la bidhaa","Price (KSh)":"Bei (KSh)","Stock Quantity":"Idadi ya bidhaa","Product Image":"Picha ya bidhaa","Product Category":"Aina ya bidhaa","Refresh Products":"Onyesha upya bidhaa","Add a New Product":"Ongeza bidhaa mpya","Edit Product":"Hariri bidhaa","Details":"Maelezo","Stock:":"Hisa:","Out of stock":"Bidhaa imeisha","Confirm payment":"Thibitisha malipo","Continue to M-Pesa":"Endelea M-Pesa","Cancel":"Ghairi","Last updated:":"Ilisasishwa mwisho:","Sale":"Mauzo","Transaction":"Muamala","Sales payment":"Malipo ya mauzo","No payout requests yet":"Bado hakuna maombi ya malipo","Paid":"Imelipwa","Rejected":"Imekataliwa","Processing":"Inachakatwa","My Shop Orders":"Maagizo ya duka langu","Refresh orders":"Onyesha upya maagizo","No shop product orders yet.":"Bado hakuna maagizo ya bidhaa za duka","Quantity:":"Idadi:","Price:":"Bei:","Order total:":"Jumla ya agizo:","Payment:":"Malipo:","Method:":"Njia:","You have no orders yet.":"Bado huna maagizo","Forgot Password?":"Umesahau nenosiri?","Sign Up":"Jisajili","Sign Out":"Toka","You have not added any favorites yet.":"Bado hujaongeza vipendwa","Product not found.":"Bidhaa haikupatikana","Your Cart":"Kikapu changu","Not enough stock available.":"Hisa haitoshi","Payment Method":"Njia ya malipo","Secure Payment":"Malipo salama","Your payment is secure and encrypted.":"Malipo yako ni salama na yamesimbwa","Clear cart":"Safisha kikapu","Seller Applications":"Maombi ya wauzaji","Awaiting approval:":"Yanasubiri kuidhinishwa:","There are no applications awaiting approval.":"Hakuna maombi yanayosubiri kuidhinishwa","Approve this seller":"Idhinisha muuzaji huyu","Admin Overview":"Muhtasari wa msimamizi","Customer Orders":"Maagizo ya wateja","No orders yet.":"Bado hakuna maagizo","Start preparing":"Anza kuandaa","Ship order":"Tuma agizo","Confirm delivery":"Thibitisha uwasilishaji","Shop Subscriptions ($5/month)":"Usajili wa duka ($5/mwezi)","No subscriptions have been recorded yet.":"Bado hakuna usajili uliorekodiwa","Seller Payout Requests":"Maombi ya malipo ya wauzaji","Reject request":"Kataa ombi","Seller Wallet Activity":"Shughuli za pochi ya muuzaji","No wallet activity yet.":"Bado hakuna shughuli za pochi","SHOP STATUS":"HALI YA DUKA","Pay $5 monthly — M-Pesa":"Lipa $5 kila mwezi — M-Pesa","View Sales Orders":"Tazama maagizo ya mauzo","Add your first product so customers can discover it.":"Ongeza bidhaa yako ya kwanza ili wateja waione","Sweet Name":"Jina la kitamu","Could not load products.":"Bidhaa hazikuweza kupakiwa.","Could not load applications.":"Maombi hayakuweza kupakiwa.","Seller approved. The shop will open after the $5 subscription is verified.":"Muuzaji ameidhinishwa. Duka litafunguliwa baada ya usajili wa $5 kuthibitishwa.","Approval failed.":"Uidhinishaji haukufaulu.","Only an administrator can change the order status.":"Msimamizi pekee ndiye anayeweza kubadilisha hali ya agizo.","Order not found or you are not allowed to change its status.":"Agizo halikupatikana au huna ruhusa ya kubadilisha hali yake.","Order status updated.":"Hali ya agizo imesasishwa.","Could not update order status.":"Hali ya agizo haikuweza kusasishwa.","Could not load shop products.":"Bidhaa za duka hazikuweza kupakiwa.","Please allow IMSIYA to access photos on your phone.":"Tafadhali ruhusu IMSIYA kufikia picha kwenye simu yako.","Could not select the image.":"Picha haikuweza kuchaguliwa.","Delete product":"Futa bidhaa","Are you sure you want to delete this product?":"Una uhakika unataka kufuta bidhaa hii?","Yes, delete":"Ndiyo, futa","Product deleted.":"Bidhaa imefutwa.","Could not delete product.":"Bidhaa haikuweza kufutwa.","Could not load wallet.":"Pochi haikuweza kupakiwa.","Enter a valid amount.":"Weka kiasi sahihi.","Enter your M-Pesa email.":"Weka barua pepe yako ya M-Pesa.","Payout request submitted. An administrator will review it and send it through M-Pesa. Your wallet is deducted only after M-Pesa confirms success.":"Ombi la malipo limetumwa. Timu italikagua na kushughulikia malipo kwa mkono.","Could not submit payout request.":"Ombi la malipo halikuweza kutumwa.","The request was marked as paid.":"Ombi limewekwa kuwa limelipwa.","The request was rejected.":"Ombi limekataliwa.","Could not update request status.":"Hali ya ombi haikuweza kusasishwa.","Could not load shop.":"Duka halikuweza kupakiwa.","M-Pesa returned approval. Final verification is handled by the M-Pesa webhook; the shop opens after the $5 payment is verified.":"M-Pesa imeidhinisha ombi. Uthibitishaji wa mwisho hufanywa kupitia webhook ya M-Pesa; duka litafunguliwa baada ya malipo ya $5 kuthibitishwa.","M-Pesa did not return an order ID. Please contact us before trying to pay again.":"M-Pesa haikurudisha kitambulisho cha agizo. Tafadhali wasiliana nasi kabla ya kujaribu kulipa tena.","M-Pesa payment was not verified.":"Malipo ya M-Pesa hayajathibitishwa.","M-Pesa payment verified. Your order is being prepared.":"Malipo ya M-Pesa yamethibitishwa. Agizo lako linaandaliwa.","M-Pesa payment could not be verified. Do not pay again until the status has been checked.":"Malipo ya M-Pesa hayakuweza kuthibitishwa. Usilipe tena kabla hali haijakaguliwa.","Order payment was cancelled. No money was charged.":"Malipo ya agizo yameghairiwa. Hakuna pesa iliyokatwa.","Payment was cancelled. Your shop is not open yet.":"Malipo yameghairiwa. Duka lako bado halijafunguliwa.","Could not verify the link.":"Kiungo hakikuweza kuthibitishwa.","Please enter your full name.":"Tafadhali weka jina lako kamili.","Enter your email and password.":"Weka barua pepe na nenosiri lako.","The email address is invalid. Please check it.":"Anwani ya barua pepe si sahihi. Tafadhali ikague.","Password must be at least 8 characters.":"Nenosiri lazima liwe na angalau herufi 8.","Account could not be created. Please try again.":"Akaunti haikuweza kuundwa. Tafadhali jaribu tena.","Registration accepted. Verify your email using the link we sent. Check Spam/Junk too.":"Usajili umepokelewa. Thibitisha barua pepe yako kupitia kiungo tulichotuma. Pia angalia Spam/Junk.","Your account has been created. Welcome to IMSIYA!":"Akaunti yako imeundwa. Karibu IMSIYA!","Sign-in did not complete. Please try again.":"Kuingia hakukukamilika. Tafadhali jaribu tena.","Registration could not finish because the email verification server has an issue. The administrator must fix Supabase SMTP settings.":"Usajili haukuweza kukamilika kwa sababu seva ya uthibitishaji wa barua pepe ina tatizo. Msimamizi lazima arekebishe mipangilio ya Supabase SMTP.","Sign-in failed. Check your details and try again.":"Kuingia kumeshindikana. Kagua taarifa zako na ujaribu tena.","Something went wrong. Please try again.":"Hitilafu imetokea. Tafadhali jaribu tena.","This product is currently unavailable.":"Bidhaa hii haipatikani kwa sasa.","The quantity cannot exceed the available stock.":"Idadi haiwezi kuzidi bidhaa zilizopo kwenye stoo.","Product added to cart.":"Bidhaa imeongezwa kwenye kikapu.","Please sign in first.":"Tafadhali ingia kwanza.","Enter your shop name.":"Weka jina la duka lako.","Shop application saved. Pay $5 per month to open the shop; an administrator will verify the payment.":"Ombi la duka limehifadhiwa. Lipa $5 kwa mwezi ili kufungua duka; msimamizi atathibitisha malipo.","Could not save shop details.":"Maelezo ya duka hayakuweza kuhifadhiwa.","Only the Super Admin can set up the M-Pesa plan.":"Msimamizi Mkuu pekee ndiye anayeweza kusanidi mpango wa M-Pesa.","M-Pesa LIVE plan could not be verified.":"Mpango wa M-Pesa LIVE haukuweza kuthibitishwa.","M-Pesa LIVE plan for $5/month has been set up and verified. No subscription was started and no payment was charged.":"Mpango wa M-Pesa LIVE wa $5/mwezi umewekwa na kuthibitishwa. Usajili haujaanzishwa na hakuna malipo yaliyotozwa.","M-Pesa plan setup failed.":"Usanidi wa mpango wa M-Pesa umeshindikana.","Please create your shop first.":"Tafadhali fungua duka lako kwanza.","M-Pesa did not return a subscription link.":"M-Pesa haikurudisha kiungo cha usajili.","Could not start payment.":"Malipo hayakuweza kuanzishwa.","Your shop is not active yet. Wait for payment verification and administrator approval.":"Duka lako bado halijaanza kufanya kazi. Subiri uthibitishaji wa malipo na idhini ya msimamizi.","Enter the product name and price.":"Weka jina na bei ya bidhaa.","The product price is invalid.":"Bei ya bidhaa si sahihi.","The product quantity is invalid.":"Idadi ya bidhaa si sahihi.","Product category not found. Check the categories in Supabase.":"Aina ya bidhaa haikupatikana. Kagua aina za bidhaa kwenye Supabase.","Could not read the image from your phone.":"Picha haikuweza kusomwa kutoka kwenye simu yako.","Product updated.":"Bidhaa imesasishwa.","Product added to your shop.":"Bidhaa imeongezwa kwenye duka lako.","Could not add the product.":"Bidhaa haikuweza kuongezwa.","Product total: KES ":"Jumla ya bidhaa: KES ","M-Pesa amount: USD ":"Kiasi cha M-Pesa: USD ","Could not load orders.":"Maagizo hayakuweza kupakiwa.","Could not load seller orders.":"Maagizo ya muuzaji hayakuweza kupakiwa.","IMSIYA SELLER":"MUUZAJI WA IMSIYA","← My Shop":"← Duka langu","Order:":"Agizo:","An administrator reviews your request and sends the payout through M-Pesa. Your wallet is deducted only after M-Pesa confirms success.":"Timu ya IMSIYA itakagua ombi lako. Malipo bado hayatumiwi kiotomatiki.","Example: 1,000":"Mfano: 1,000","Your payout will be sent to your M-Pesa email.":"Malipo yako yatatumwa kwenye barua pepe yako ya M-Pesa.","M-Pesa Payout":"Malipo ya M-Pesa","IMSIYA will review the request. It will be marked as paid only after M-Pesa confirms the transfer.":"IMSIYA itakagua ombi. Litawekwa kuwa limelipwa tu baada ya M-Pesa kuthibitisha uhamisho.","Your submitted requests will appear here.":"Maombi uliyowasilisha yataonekana hapa.","Status:":"Hali:","← Back to Shop":"← Rudi dukani","IMSIYA Product":"Bidhaa ya IMSIYA","← Back to Profile":"← Rudi kwenye wasifu","Create an account to buy and sell sweets.":"Fungua akaunti ili kununua na kuuza vitamu.","Sign in to continue shopping.":"Ingia ili uendelee kufanya manunuzi.","Enter your email address first.":"Weka anwani yako ya barua pepe kwanza.","If the email is valid, a password reset link has been sent.":"Ikiwa barua pepe ni sahihi, kiungo cha kuweka upya nenosiri kimetumwa.","Don't have an account?":"Huna akaunti?","IMSIYA Customer":"Mteja wa IMSIYA","Account Details":"Maelezo ya akaunti","Email:":"Barua pepe:","Account type: ":"Aina ya akaunti: ","Language":"Lugha","My Shop and Seller Account":"Duka langu na akaunti ya muuzaji","Seller Wallet":"Pochi ya muuzaji","My Cart":"Kikapu changu","← Back to Home":"← Rudi mwanzo","← Back to Products":"← Rudi kwenye bidhaa","No additional description has been added yet.":"Bado hakuna maelezo ya ziada yaliyowekwa.","Pay Now with M-Pesa":"Lipa sasa kwa M-Pesa","IMSIYA Admin":"Usimamizi wa IMSIYA","M-Pesa LIVE — $5/month":"M-Pesa LIVE — $5/mwezi","Set up and verify the product and billing plan. This will not start a subscription or charge money.":"Sanidi na uthibitishe bidhaa na mpango wa malipo. Hii haitaanzisha usajili wala kutoza pesa.","Set up M-Pesa LIVE Plan":"Sanidi mpango wa M-Pesa LIVE","No description provided":"Hakuna maelezo yaliyotolewa","Note: approving a seller does not activate the shop until the $5 subscription payment is verified.":"Kumbuka: kumuidhinisha muuzaji hakuwashi duka hadi malipo ya usajili wa $5 yathibitishwe.","Orders:":"Maagizo:","most recent":"ya hivi karibuni","Not specified":"Haijabainishwa","This order has been delivered.":"Agizo hili limewasilishwa.","Started:":"Ilianza:","Expires:":"Inaisha:","No payout requests yet.":"Bado hakuna maombi ya malipo.","Use the button below to send this approved payout through M-Pesa. The wallet is deducted only after M-Pesa confirms success.":"Muhimu: tuma pesa kupitia M-Pesa kwanza; kitufe kilicho hapa chini kinarekodi tu uhamisho ambao tayari umefanya.","Payout account:":"Akaunti ya kupokea malipo:","Confirm: M-Pesa transfer sent":"Thibitisha: Uhamisho wa M-Pesa umetumwa","No details provided":"Hakuna maelezo yaliyotolewa","Loading your shop...":"Duka lako linapakia...","Information customers will see.":"Maelezo ambayo wateja wataona.","Example: IMSIYA Sweets":"Mfano: IMSIYA Sweets","Tell customers about your shop...":"Waeleze wateja kuhusu duka lako...","● Open":"● Limefunguliwa","● Pending":"● Linasubiri","USD / month":"USD / mwezi","↻  Check Shop Status":"↻  Angalia hali ya duka","Track customer purchases and sales orders.":"Fuatilia ununuzi wa wateja na maagizo ya mauzo.","Manage the sweets you are selling.":"Dhibiti vitamu unavyouza.","Enter the details of your product.":"Weka maelezo ya bidhaa yako.","Describe the product":"Eleza bidhaa","＋  Choose a Photo":"＋  Chagua picha","JPG, PNG or WEBP image; up to 5 MB.":"Picha ya JPG, PNG au WEBP; hadi MB 5.","Or enter an image URL (https://...)":"Au weka kiungo cha picha (https://...)","Sweetness for Everyone":"Utamu kwa kila mtu","Admin":"Msimamizi"},
  fr: {"My Wallet":"Mon portefeuille","YOUR SALES BALANCE":"SOLDE DE VOS VENTES","You keep 100% of your verified sales.":"Vous conservez 100 % de vos ventes vérifiées.","Refresh wallet":"Actualiser le portefeuille","Activity":"Activité","Transaction history":"Historique des transactions","No activity yet":"Aucune activité pour le moment","Verified sales will appear here.":"Les ventes vérifiées apparaîtront ici.","Request a payout":"Demander un versement","Amount (KSh)":"Montant (KSh)","Payout method":"Mode de versement","M-Pesa email":"E-mail M-Pesa","Submit request":"Envoyer la demande","My Requests":"Mes demandes","Awaiting review":"En attente de vérification","My Shop":"Ma boutique","Manage your shop and the products you sell.":"Gérez votre boutique et les produits que vous vendez.","Shop Details":"Détails de la boutique","Shop Name":"Nom de la boutique","Shop Description":"Description de la boutique","Save Shop Details":"Enregistrer les détails","Shop subscription":"Abonnement de la boutique","Shop Orders":"Commandes de la boutique","My Products":"Mes produits","No products yet":"Aucun produit pour le moment","Add Product":"Ajouter un produit","Product Name":"Nom du produit","Price (KSh)":"Prix (KSh)","Stock Quantity":"Quantité en stock","Product Image":"Image du produit","Product Category":"Catégorie du produit","Refresh Products":"Actualiser les produits","Add a New Product":"Ajouter un nouveau produit","Edit Product":"Modifier le produit"},
  es: {"My Wallet":"Mi cartera","YOUR SALES BALANCE":"SALDO DE TUS VENTAS","You keep 100% of your verified sales.":"Conservas el 100 % de tus ventas verificadas.","Refresh wallet":"Actualizar cartera","Activity":"Actividad","Transaction history":"Historial de transacciones","No activity yet":"Aún no hay actividad","Verified sales will appear here.":"Las ventas verificadas aparecerán aquí.","Request a payout":"Solicitar un pago","Amount (KSh)":"Importe (KSh)","Payout method":"Método de pago","M-Pesa email":"Correo de M-Pesa","Submit request":"Enviar solicitud","My Requests":"Mis solicitudes","Awaiting review":"Pendiente de revisión","My Shop":"Mi tienda","Manage your shop and the products you sell.":"Administra tu tienda y los productos que vendes.","Shop Details":"Detalles de la tienda","Shop Name":"Nombre de la tienda","Shop Description":"Descripción de la tienda","Save Shop Details":"Guardar detalles","Shop subscription":"Suscripción de la tienda","Shop Orders":"Pedidos de la tienda","My Products":"Mis productos","No products yet":"Aún no hay productos","Add Product":"Añadir producto","Product Name":"Nombre del producto","Price (KSh)":"Precio (KSh)","Stock Quantity":"Cantidad en inventario","Product Image":"Imagen del producto","Product Category":"Categoría del producto","Refresh Products":"Actualizar productos","Add a New Product":"Añadir un producto nuevo","Edit Product":"Editar producto"},
  de: {"My Wallet":"Mein Guthaben","YOUR SALES BALANCE":"DEIN VERKAUFSKONTO","You keep 100% of your verified sales.":"Du behältst 100 % deiner bestätigten Verkäufe.","Refresh wallet":"Guthaben aktualisieren","Activity":"Aktivität","Transaction history":"Transaktionsverlauf","No activity yet":"Noch keine Aktivität","Verified sales will appear here.":"Bestätigte Verkäufe erscheinen hier.","Request a payout":"Auszahlung anfordern","Amount (KSh)":"Betrag (KSh)","Payout method":"Auszahlungsmethode","M-Pesa email":"M-Pesa-E-Mail","Submit request":"Anfrage senden","My Requests":"Meine Anfragen","Awaiting review":"Wird geprüft","My Shop":"Mein Shop","Manage your shop and the products you sell.":"Verwalte deinen Shop und deine Produkte.","Shop Details":"Shop-Details","Shop Name":"Shopname","Shop Description":"Shopbeschreibung","Save Shop Details":"Shop-Details speichern","Shop subscription":"Shop-Abonnement","Shop Orders":"Shop-Bestellungen","My Products":"Meine Produkte","No products yet":"Noch keine Produkte","Add Product":"Produkt hinzufügen","Product Name":"Produktname","Price (KSh)":"Preis (KSh)","Stock Quantity":"Lagerbestand","Product Image":"Produktbild","Product Category":"Produktkategorie","Refresh Products":"Produkte aktualisieren","Add a New Product":"Neues Produkt hinzufügen","Edit Product":"Produkt bearbeiten"},
  it: {"My Wallet":"Il mio portafoglio","YOUR SALES BALANCE":"SALDO DELLE TUE VENDITE","You keep 100% of your verified sales.":"Mantieni il 100% delle vendite verificate.","Refresh wallet":"Aggiorna portafoglio","Activity":"Attività","Transaction history":"Cronologia transazioni","No activity yet":"Nessuna attività","Verified sales will appear here.":"Le vendite verificate appariranno qui.","Request a payout":"Richiedi un pagamento","Amount (KSh)":"Importo (KSh)","Payout method":"Metodo di pagamento","M-Pesa email":"Email M-Pesa","Submit request":"Invia richiesta","My Requests":"Le mie richieste","Awaiting review":"In attesa di revisione","My Shop":"Il mio negozio","Manage your shop and the products you sell.":"Gestisci il negozio e i prodotti che vendi.","Shop Details":"Dettagli del negozio","Shop Name":"Nome del negozio","Shop Description":"Descrizione del negozio","Save Shop Details":"Salva dettagli","Shop subscription":"Abbonamento negozio","Shop Orders":"Ordini del negozio","My Products":"I miei prodotti","No products yet":"Ancora nessun prodotto","Add Product":"Aggiungi prodotto","Product Name":"Nome prodotto","Price (KSh)":"Prezzo (KSh)","Stock Quantity":"Quantità disponibile","Product Image":"Immagine prodotto","Product Category":"Categoria prodotto","Refresh Products":"Aggiorna prodotti","Add a New Product":"Aggiungi un nuovo prodotto","Edit Product":"Modifica prodotto"},
  pt: {"My Wallet":"Minha carteira","YOUR SALES BALANCE":"SALDO DAS SUAS VENDAS","You keep 100% of your verified sales.":"Você fica com 100% das vendas verificadas.","Refresh wallet":"Atualizar carteira","Activity":"Atividade","Transaction history":"Histórico de transações","No activity yet":"Ainda não há atividade","Verified sales will appear here.":"As vendas verificadas aparecerão aqui.","Request a payout":"Solicitar pagamento","Amount (KSh)":"Valor (KSh)","Payout method":"Método de pagamento","M-Pesa email":"E-mail do M-Pesa","Submit request":"Enviar solicitação","My Requests":"Minhas solicitações","Awaiting review":"Aguardando análise","My Shop":"Minha loja","Manage your shop and the products you sell.":"Gerencie sua loja e os produtos que você vende.","Shop Details":"Detalhes da loja","Shop Name":"Nome da loja","Shop Description":"Descrição da loja","Save Shop Details":"Salvar detalhes","Shop subscription":"Assinatura da loja","Shop Orders":"Pedidos da loja","My Products":"Meus produtos","No products yet":"Ainda não há produtos","Add Product":"Adicionar produto","Product Name":"Nome do produto","Price (KSh)":"Preço (KSh)","Stock Quantity":"Quantidade em estoque","Product Image":"Imagem do produto","Product Category":"Categoria do produto","Refresh Products":"Atualizar produtos","Add a New Product":"Adicionar novo produto","Edit Product":"Editar produto"},
  tr: {"My Wallet":"Cüzdanım","YOUR SALES BALANCE":"SATIŞ BAKİYENİZ","You keep 100% of your verified sales.":"Onaylanmış satışlarınızın %100'ü sizde kalır.","Refresh wallet":"Cüzdanı yenile","Activity":"Etkinlik","Transaction history":"İşlem geçmişi","No activity yet":"Henüz etkinlik yok","Verified sales will appear here.":"Onaylanan satışlar burada görünecek.","Request a payout":"Ödeme talep et","Amount (KSh)":"Tutar (KSh)","Payout method":"Ödeme yöntemi","M-Pesa email":"M-Pesa e-postası","Submit request":"Talebi gönder","My Requests":"Taleplerim","Awaiting review":"İnceleme bekliyor","My Shop":"Mağazam","Manage your shop and the products you sell.":"Mağazanızı ve sattığınız ürünleri yönetin.","Shop Details":"Mağaza bilgileri","Shop Name":"Mağaza adı","Shop Description":"Mağaza açıklaması","Save Shop Details":"Mağaza bilgilerini kaydet","Shop subscription":"Mağaza aboneliği","Shop Orders":"Mağaza siparişleri","My Products":"Ürünlerim","No products yet":"Henüz ürün yok","Add Product":"Ürün ekle","Product Name":"Ürün adı","Price (KSh)":"Fiyat (KSh)","Stock Quantity":"Stok miktarı","Product Image":"Ürün görseli","Product Category":"Ürün kategorisi","Refresh Products":"Ürünleri yenile","Add a New Product":"Yeni ürün ekle","Edit Product":"Ürünü düzenle"},
  nl: {"My Wallet":"Mijn portemonnee","YOUR SALES BALANCE":"JE VERKOOPSALDO","You keep 100% of your verified sales.":"Je behoudt 100% van je geverifieerde verkopen.","Refresh wallet":"Portemonnee vernieuwen","Activity":"Activiteit","Transaction history":"Transactiegeschiedenis","No activity yet":"Nog geen activiteit","Verified sales will appear here.":"Geverifieerde verkopen verschijnen hier.","Request a payout":"Uitbetaling aanvragen","Amount (KSh)":"Bedrag (KSh)","Payout method":"Uitbetalingsmethode","M-Pesa email":"M-Pesa-e-mailadres","Submit request":"Verzoek verzenden","My Requests":"Mijn verzoeken","Awaiting review":"Wacht op beoordeling","My Shop":"Mijn winkel","Manage your shop and the products you sell.":"Beheer je winkel en de producten die je verkoopt.","Shop Details":"Winkelgegevens","Shop Name":"Winkelnaam","Shop Description":"Winkelbeschrijving","Save Shop Details":"Winkelgegevens opslaan","Shop subscription":"Winkelabonnement","Shop Orders":"Winkelbestellingen","My Products":"Mijn producten","No products yet":"Nog geen producten","Add Product":"Product toevoegen","Product Name":"Productnaam","Price (KSh)":"Prijs (KSh)","Stock Quantity":"Voorraadhoeveelheid","Product Image":"Productafbeelding","Product Category":"Productcategorie","Refresh Products":"Producten vernieuwen","Add a New Product":"Nieuw product toevoegen","Edit Product":"Product bewerken"},
  zh: {"My Wallet":"我的钱包","YOUR SALES BALANCE":"您的销售余额","You keep 100% of your verified sales.":"您保留已验证销售额的100%。","Refresh wallet":"刷新钱包","Activity":"活动","Transaction history":"交易记录","No activity yet":"暂无活动","Verified sales will appear here.":"已验证的销售将显示在这里。","Request a payout":"申请提现","Amount (KSh)":"金额 (KSh)","Payout method":"提现方式","M-Pesa email":"M-Pesa邮箱","Submit request":"提交申请","My Requests":"我的申请","Awaiting review":"等待审核","My Shop":"我的店铺","Manage your shop and the products you sell.":"管理您的店铺和所售商品。","Shop Details":"店铺详情","Shop Name":"店铺名称","Shop Description":"店铺描述","Save Shop Details":"保存店铺详情","Shop subscription":"店铺订阅","Shop Orders":"店铺订单","My Products":"我的商品","No products yet":"暂无商品","Add Product":"添加商品","Product Name":"商品名称","Price (KSh)":"价格 (KSh)","Stock Quantity":"库存数量","Product Image":"商品图片","Product Category":"商品类别","Refresh Products":"刷新商品","Add a New Product":"添加新商品","Edit Product":"编辑商品"},
  ja: {"My Wallet":"マイウォレット","YOUR SALES BALANCE":"売上残高","You keep 100% of your verified sales.":"確認済み売上の100%を受け取れます。","Refresh wallet":"ウォレットを更新","Activity":"アクティビティ","Transaction history":"取引履歴","No activity yet":"まだ履歴はありません","Verified sales will appear here.":"確認済みの売上がここに表示されます。","Request a payout":"出金を申請","Amount (KSh)":"金額 (KSh)","Payout method":"出金方法","M-Pesa email":"M-Pesaメールアドレス","Submit request":"申請する","My Requests":"申請一覧","Awaiting review":"確認待ち","My Shop":"マイショップ","Manage your shop and the products you sell.":"ショップと販売商品を管理します。","Shop Details":"ショップ詳細","Shop Name":"ショップ名","Shop Description":"ショップの説明","Save Shop Details":"ショップ情報を保存","Shop subscription":"ショップ購読","Shop Orders":"ショップ注文","My Products":"マイ商品","No products yet":"商品はまだありません","Add Product":"商品を追加","Product Name":"商品名","Price (KSh)":"価格 (KSh)","Stock Quantity":"在庫数","Product Image":"商品画像","Product Category":"商品カテゴリ","Refresh Products":"商品を更新","Add a New Product":"新しい商品を追加","Edit Product":"商品を編集"},
  ko: {"My Wallet":"내 지갑","YOUR SALES BALANCE":"판매 잔액","You keep 100% of your verified sales.":"확인된 판매액의 100%를 보유합니다.","Refresh wallet":"지갑 새로고침","Activity":"활동","Transaction history":"거래 내역","No activity yet":"아직 활동이 없습니다","Verified sales will appear here.":"확인된 판매가 여기에 표시됩니다.","Request a payout":"출금 요청","Amount (KSh)":"금액 (KSh)","Payout method":"출금 방법","M-Pesa email":"M-Pesa 이메일","Submit request":"요청 제출","My Requests":"내 요청","Awaiting review":"검토 대기 중","My Shop":"내 상점","Manage your shop and the products you sell.":"상점과 판매 상품을 관리하세요.","Shop Details":"상점 정보","Shop Name":"상점 이름","Shop Description":"상점 설명","Save Shop Details":"상점 정보 저장","Shop subscription":"상점 구독","Shop Orders":"상점 주문","My Products":"내 상품","No products yet":"아직 상품이 없습니다","Add Product":"상품 추가","Product Name":"상품명","Price (KSh)":"가격 (KSh)","Stock Quantity":"재고 수량","Product Image":"상품 이미지","Product Category":"상품 카테고리","Refresh Products":"상품 새로고침","Add a New Product":"새 상품 추가","Edit Product":"상품 수정"},
  hi: {"My Wallet":"मेरा वॉलेट","YOUR SALES BALANCE":"आपकी बिक्री शेष राशि","You keep 100% of your verified sales.":"आप अपनी सत्यापित बिक्री का 100% रखते हैं।","Refresh wallet":"वॉलेट रीफ़्रेश करें","Activity":"गतिविधि","Transaction history":"लेन-देन इतिहास","No activity yet":"अभी कोई गतिविधि नहीं","Verified sales will appear here.":"सत्यापित बिक्री यहाँ दिखाई देगी।","Request a payout":"भुगतान का अनुरोध करें","Amount (KSh)":"राशि (KSh)","Payout method":"भुगतान विधि","M-Pesa email":"M-Pesa ईमेल","Submit request":"अनुरोध भेजें","My Requests":"मेरे अनुरोध","Awaiting review":"समीक्षा की प्रतीक्षा","My Shop":"मेरी दुकान","Manage your shop and the products you sell.":"अपनी दुकान और बेचे जाने वाले उत्पादों का प्रबंधन करें।","Shop Details":"दुकान का विवरण","Shop Name":"दुकान का नाम","Shop Description":"दुकान का विवरण","Save Shop Details":"दुकान का विवरण सहेजें","Shop subscription":"दुकान सदस्यता","Shop Orders":"दुकान के ऑर्डर","My Products":"मेरे उत्पाद","No products yet":"अभी कोई उत्पाद नहीं","Add Product":"उत्पाद जोड़ें","Product Name":"उत्पाद का नाम","Price (KSh)":"कीमत (KSh)","Stock Quantity":"स्टॉक मात्रा","Product Image":"उत्पाद की तस्वीर","Product Category":"उत्पाद श्रेणी","Refresh Products":"उत्पाद रीफ़्रेश करें","Add a New Product":"नया उत्पाद जोड़ें","Edit Product":"उत्पाद संपादित करें"},
  ru: {"My Wallet":"Мой кошелёк","YOUR SALES BALANCE":"БАЛАНС ПРОДАЖ","You keep 100% of your verified sales.":"Вы получаете 100% подтверждённых продаж.","Refresh wallet":"Обновить кошелёк","Activity":"Активность","Transaction history":"История операций","No activity yet":"Пока нет активности","Verified sales will appear here.":"Подтверждённые продажи появятся здесь.","Request a payout":"Запросить выплату","Amount (KSh)":"Сумма (KSh)","Payout method":"Способ выплаты","M-Pesa email":"Электронная почта M-Pesa","Submit request":"Отправить запрос","My Requests":"Мои запросы","Awaiting review":"Ожидает проверки","My Shop":"Мой магазин","Manage your shop and the products you sell.":"Управляйте магазином и товарами.","Shop Details":"Данные магазина","Shop Name":"Название магазина","Shop Description":"Описание магазина","Save Shop Details":"Сохранить данные магазина","Shop subscription":"Подписка магазина","Shop Orders":"Заказы магазина","My Products":"Мои товары","No products yet":"Пока нет товаров","Add Product":"Добавить товар","Product Name":"Название товара","Price (KSh)":"Цена (KSh)","Stock Quantity":"Количество на складе","Product Image":"Изображение товара","Product Category":"Категория товара","Refresh Products":"Обновить товары","Add a New Product":"Добавить новый товар","Edit Product":"Изменить товар"},
  id: {"My Wallet":"Dompet saya","YOUR SALES BALANCE":"SALDO PENJUALAN ANDA","You keep 100% of your verified sales.":"Anda menerima 100% dari penjualan terverifikasi.","Refresh wallet":"Segarkan dompet","Activity":"Aktivitas","Transaction history":"Riwayat transaksi","No activity yet":"Belum ada aktivitas","Verified sales will appear here.":"Penjualan terverifikasi akan muncul di sini.","Request a payout":"Minta pencairan","Amount (KSh)":"Jumlah (KSh)","Payout method":"Metode pencairan","M-Pesa email":"Email M-Pesa","Submit request":"Kirim permintaan","My Requests":"Permintaan saya","Awaiting review":"Menunggu peninjauan","My Shop":"Toko saya","Manage your shop and the products you sell.":"Kelola toko dan produk yang Anda jual.","Shop Details":"Detail toko","Shop Name":"Nama toko","Shop Description":"Deskripsi toko","Save Shop Details":"Simpan detail toko","Shop subscription":"Langganan toko","Shop Orders":"Pesanan toko","My Products":"Produk saya","No products yet":"Belum ada produk","Add Product":"Tambah produk","Product Name":"Nama produk","Price (KSh)":"Harga (KSh)","Stock Quantity":"Jumlah stok","Product Image":"Gambar produk","Product Category":"Kategori produk","Refresh Products":"Segarkan produk","Add a New Product":"Tambah produk baru","Edit Product":"Edit produk"},
  ur: {"My Wallet":"میرا والیٹ","YOUR SALES BALANCE":"آپ کی فروخت کا بیلنس","You keep 100% of your verified sales.":"آپ اپنی تصدیق شدہ فروخت کا 100٪ رکھتے ہیں۔","Refresh wallet":"والیٹ تازہ کریں","Activity":"سرگرمی","Transaction history":"لین دین کی تاریخ","No activity yet":"ابھی کوئی سرگرمی نہیں","Verified sales will appear here.":"تصدیق شدہ فروخت یہاں دکھائی دے گی۔","Request a payout":"رقم نکلوانے کی درخواست","Amount (KSh)":"رقم (KSh)","Payout method":"ادائیگی کا طریقہ","M-Pesa email":"M-Pesa ای میل","Submit request":"درخواست جمع کریں","My Requests":"میری درخواستیں","Awaiting review":"جائزے کا انتظار","My Shop":"میری دکان","Manage your shop and the products you sell.":"اپنی دکان اور فروخت کی مصنوعات کا انتظام کریں۔","Shop Details":"دکان کی تفصیلات","Shop Name":"دکان کا نام","Shop Description":"دکان کی تفصیل","Save Shop Details":"دکان کی تفصیلات محفوظ کریں","Shop subscription":"دکان کی رکنیت","Shop Orders":"دکان کے آرڈرز","My Products":"میری مصنوعات","No products yet":"ابھی کوئی مصنوعات نہیں","Add Product":"مصنوعات شامل کریں","Product Name":"مصنوعات کا نام","Price (KSh)":"قیمت (KSh)","Stock Quantity":"اسٹاک کی مقدار","Product Image":"مصنوعات کی تصویر","Product Category":"مصنوعات کی قسم","Refresh Products":"مصنوعات تازہ کریں","Add a New Product":"نئی مصنوعات شامل کریں","Edit Product":"مصنوعات میں ترمیم"},
  fa: {"My Wallet":"کیف پول من","YOUR SALES BALANCE":"موجودی فروش شما","You keep 100% of your verified sales.":"۱۰۰٪ فروش تأییدشده برای شماست.","Refresh wallet":"به‌روزرسانی کیف پول","Activity":"فعالیت","Transaction history":"تاریخچه تراکنش‌ها","No activity yet":"هنوز فعالیتی وجود ندارد","Verified sales will appear here.":"فروش‌های تأییدشده اینجا نمایش داده می‌شوند.","Request a payout":"درخواست برداشت","Amount (KSh)":"مبلغ (KSh)","Payout method":"روش برداشت","M-Pesa email":"ایمیل M-Pesa","Submit request":"ارسال درخواست","My Requests":"درخواست‌های من","Awaiting review":"در انتظار بررسی","My Shop":"فروشگاه من","Manage your shop and the products you sell.":"فروشگاه و محصولات خود را مدیریت کنید.","Shop Details":"جزئیات فروشگاه","Shop Name":"نام فروشگاه","Shop Description":"توضیحات فروشگاه","Save Shop Details":"ذخیره جزئیات فروشگاه","Shop subscription":"اشتراک فروشگاه","Shop Orders":"سفارش‌های فروشگاه","My Products":"محصولات من","No products yet":"هنوز محصولی وجود ندارد","Add Product":"افزودن محصول","Product Name":"نام محصول","Price (KSh)":"قیمت (KSh)","Stock Quantity":"تعداد موجودی","Product Image":"تصویر محصول","Product Category":"دسته‌بندی محصول","Refresh Products":"به‌روزرسانی محصولات","Add a New Product":"افزودن محصول جدید","Edit Product":"ویرایش محصول"},
  ms: {"My Wallet":"Dompet saya","YOUR SALES BALANCE":"BAKI JUALAN ANDA","You keep 100% of your verified sales.":"Anda menyimpan 100% jualan yang disahkan.","Refresh wallet":"Segar semula dompet","Activity":"Aktiviti","Transaction history":"Sejarah transaksi","No activity yet":"Belum ada aktiviti","Verified sales will appear here.":"Jualan yang disahkan akan dipaparkan di sini.","Request a payout":"Minta pembayaran","Amount (KSh)":"Jumlah (KSh)","Payout method":"Kaedah pembayaran","M-Pesa email":"E-mel M-Pesa","Submit request":"Hantar permintaan","My Requests":"Permintaan saya","Awaiting review":"Menunggu semakan","My Shop":"Kedai saya","Manage your shop and the products you sell.":"Urus kedai dan produk yang anda jual.","Shop Details":"Butiran kedai","Shop Name":"Nama kedai","Shop Description":"Penerangan kedai","Save Shop Details":"Simpan butiran kedai","Shop subscription":"Langganan kedai","Shop Orders":"Pesanan kedai","My Products":"Produk saya","No products yet":"Belum ada produk","Add Product":"Tambah produk","Product Name":"Nama produk","Price (KSh)":"Harga (KSh)","Stock Quantity":"Kuantiti stok","Product Image":"Imej produk","Product Category":"Kategori produk","Refresh Products":"Segar semula produk","Add a New Product":"Tambah produk baharu","Edit Product":"Edit produk"},
  bn: {"My Wallet":"আমার ওয়ালেট","YOUR SALES BALANCE":"আপনার বিক্রির ব্যালেন্স","You keep 100% of your verified sales.":"আপনি যাচাইকৃত বিক্রির ১০০% পাবেন।","Refresh wallet":"ওয়ালেট রিফ্রেশ করুন","Activity":"কার্যকলাপ","Transaction history":"লেনদেনের ইতিহাস","No activity yet":"এখনও কোনো কার্যকলাপ নেই","Verified sales will appear here.":"যাচাইকৃত বিক্রি এখানে দেখা যাবে।","Request a payout":"পেমেন্টের অনুরোধ করুন","Amount (KSh)":"পরিমাণ (KSh)","Payout method":"পেমেন্ট পদ্ধতি","M-Pesa email":"M-Pesa ইমেইল","Submit request":"অনুরোধ জমা দিন","My Requests":"আমার অনুরোধ","Awaiting review":"পর্যালোচনার অপেক্ষায়","My Shop":"আমার দোকান","Manage your shop and the products you sell.":"আপনার দোকান ও বিক্রির পণ্য পরিচালনা করুন।","Shop Details":"দোকানের বিবরণ","Shop Name":"দোকানের নাম","Shop Description":"দোকানের বর্ণনা","Save Shop Details":"দোকানের বিবরণ সংরক্ষণ","Shop subscription":"দোকানের সাবস্ক্রিপশন","Shop Orders":"দোকানের অর্ডার","My Products":"আমার পণ্য","No products yet":"এখনও কোনো পণ্য নেই","Add Product":"পণ্য যোগ করুন","Product Name":"পণ্যের নাম","Price (KSh)":"দাম (KSh)","Stock Quantity":"মজুতের পরিমাণ","Product Image":"পণ্যের ছবি","Product Category":"পণ্যের বিভাগ","Refresh Products":"পণ্য রিফ্রেশ করুন","Add a New Product":"নতুন পণ্য যোগ করুন","Edit Product":"পণ্য সম্পাদনা"},
  am: {"My Wallet":"የእኔ ቦርሳ","YOUR SALES BALANCE":"የሽያጭ ቀሪ ሂሳብዎ","You keep 100% of your verified sales.":"ከተረጋገጠ ሽያጭዎ 100% ይይዛሉ።","Refresh wallet":"ቦርሳን አድስ","Activity":"እንቅስቃሴ","Transaction history":"የግብይት ታሪክ","No activity yet":"እስካሁን እንቅስቃሴ የለም","Verified sales will appear here.":"የተረጋገጡ ሽያጮች እዚህ ይታያሉ።","Request a payout":"ክፍያ ይጠይቁ","Amount (KSh)":"መጠን (KSh)","Payout method":"የክፍያ ዘዴ","M-Pesa email":"የM-Pesa ኢሜይል","Submit request":"ጥያቄ አስገባ","My Requests":"ጥያቄዎቼ","Awaiting review":"ግምገማ በመጠባበቅ ላይ","My Shop":"የእኔ መደብር","Manage your shop and the products you sell.":"መደብርዎንና የሚሸጧቸውን ምርቶች ያስተዳድሩ።","Shop Details":"የመደብር ዝርዝሮች","Shop Name":"የመደብር ስም","Shop Description":"የመደብር መግለጫ","Save Shop Details":"የመደብር ዝርዝሮችን አስቀምጥ","Shop subscription":"የመደብር ምዝገባ","Shop Orders":"የመደብር ትዕዛዞች","My Products":"ምርቶቼ","No products yet":"እስካሁን ምርቶች የሉም","Add Product":"ምርት ጨምር","Product Name":"የምርት ስም","Price (KSh)":"ዋጋ (KSh)","Stock Quantity":"የክምችት ብዛት","Product Image":"የምርት ምስል","Product Category":"የምርት ምድብ","Refresh Products":"ምርቶችን አድስ","Add a New Product":"አዲስ ምርት ጨምር","Edit Product":"ምርት አርትዕ"},
  ha: {"My Wallet":"Wallet dina","YOUR SALES BALANCE":"MA'AUNIN SALLAR KA","You keep 100% of your verified sales.":"Kana riƙe da kashi 100% na tallace-tallacen da aka tabbatar.","Refresh wallet":"Sabunta wallet","Activity":"Ayyuka","Transaction history":"Tarihin ma'amaloli","No activity yet":"Babu wani aiki tukuna","Verified sales will appear here.":"Tallace-tallacen da aka tabbatar za su bayyana a nan.","Request a payout":"Nemi biyan kuɗi","Amount (KSh)":"Adadi (KSh)","Payout method":"Hanyar biyan kuɗi","M-Pesa email":"Imel na M-Pesa","Submit request":"Aika buƙata","My Requests":"Buƙatuna","Awaiting review":"Ana jiran dubawa","My Shop":"Shagona","Manage your shop and the products you sell.":"Sarrafa shagonka da kayayyakin da kake sayarwa.","Shop Details":"Bayanin shago","Shop Name":"Sunan shago","Shop Description":"Bayanin shago","Save Shop Details":"Ajiye bayanin shago","Shop subscription":"Rajistar shago","Shop Orders":"Odar shago","My Products":"Kayayyakin nawa","No products yet":"Babu kayayyaki tukuna","Add Product":"Ƙara kaya","Product Name":"Sunan kaya","Price (KSh)":"Farashi (KSh)","Stock Quantity":"Adadin kaya","Product Image":"Hoton kaya","Product Category":"Rukunin kaya","Refresh Products":"Sabunta kayayyaki","Add a New Product":"Ƙara sabon kaya","Edit Product":"Gyara kaya"},
  yo: {"My Wallet":"Apamọwọ mi","YOUR SALES BALANCE":"ÌWỌ̀N TÍTÀ RẸ","You keep 100% of your verified sales.":"O gba 100% ti àwọn títà tí a fìdí rẹ̀ múlẹ̀.","Refresh wallet":"Tún apamọwọ ṣe","Activity":"Ìṣe","Transaction history":"Ìtàn ìṣòwò","No activity yet":"Kò sí ìṣe kankan síbẹ̀","Verified sales will appear here.":"Àwọn títà tí a fìdí rẹ̀ múlẹ̀ yóò hàn níbí.","Request a payout":"Béèrè ìsanwó","Amount (KSh)":"Iye (KSh)","Payout method":"Ọ̀nà ìsanwó","M-Pesa email":"Ímeèlì M-Pesa","Submit request":"Fi ìbéèrè ránṣẹ́","My Requests":"Àwọn ìbéèrè mi","Awaiting review":"Ń dúró de àyẹ̀wò","My Shop":"Ilé ìtajà mi","Manage your shop and the products you sell.":"Ṣàkóso ilé ìtajà rẹ àti àwọn ọjà tí o ń tà.","Shop Details":"Àlàyé ilé ìtajà","Shop Name":"Orúkọ ilé ìtajà","Shop Description":"Àpèjúwe ilé ìtajà","Save Shop Details":"Fi àlàyé pamọ́","Shop subscription":"Ìforúkọsílẹ̀ ilé ìtajà","Shop Orders":"Àṣẹ ilé ìtajà","My Products":"Àwọn ọjà mi","No products yet":"Kò sí ọjà kankan síbẹ̀","Add Product":"Fi ọjà kún un","Product Name":"Orúkọ ọjà","Price (KSh)":"Iye (KSh)","Stock Quantity":"Iye ọjà tó wà","Product Image":"Àwòrán ọjà","Product Category":"Ẹ̀ka ọjà","Refresh Products":"Tún àwọn ọjà ṣe","Add a New Product":"Fi ọjà tuntun kún un","Edit Product":"Ṣàtúnṣe ọjà"},
  th: {"My Wallet":"กระเป๋าเงินของฉัน","YOUR SALES BALANCE":"ยอดขายของคุณ","You keep 100% of your verified sales.":"คุณได้รับยอดขายที่ยืนยันแล้ว 100%","Refresh wallet":"รีเฟรชกระเป๋าเงิน","Activity":"กิจกรรม","Transaction history":"ประวัติธุรกรรม","No activity yet":"ยังไม่มีกิจกรรม","Verified sales will appear here.":"ยอดขายที่ยืนยันแล้วจะแสดงที่นี่","Request a payout":"ขอถอนเงิน","Amount (KSh)":"จำนวนเงิน (KSh)","Payout method":"วิธีรับเงิน","M-Pesa email":"อีเมล M-Pesa","Submit request":"ส่งคำขอ","My Requests":"คำขอของฉัน","Awaiting review":"รอการตรวจสอบ","My Shop":"ร้านค้าของฉัน","Manage your shop and the products you sell.":"จัดการร้านค้าและสินค้าที่คุณขาย","Shop Details":"รายละเอียดร้านค้า","Shop Name":"ชื่อร้านค้า","Shop Description":"คำอธิบายร้านค้า","Save Shop Details":"บันทึกรายละเอียดร้านค้า","Shop subscription":"การสมัครสมาชิกร้านค้า","Shop Orders":"คำสั่งซื้อของร้านค้า","My Products":"สินค้าของฉัน","No products yet":"ยังไม่มีสินค้า","Add Product":"เพิ่มสินค้า","Product Name":"ชื่อสินค้า","Price (KSh)":"ราคา (KSh)","Stock Quantity":"จำนวนสินค้าในคลัง","Product Image":"รูปสินค้า","Product Category":"หมวดหมู่สินค้า","Refresh Products":"รีเฟรชสินค้า","Add a New Product":"เพิ่มสินค้าใหม่","Edit Product":"แก้ไขสินค้า"},
  vi: {"My Wallet":"Ví của tôi","YOUR SALES BALANCE":"SỐ DƯ BÁN HÀNG","You keep 100% of your verified sales.":"Bạn giữ 100% doanh số đã xác minh.","Refresh wallet":"Làm mới ví","Activity":"Hoạt động","Transaction history":"Lịch sử giao dịch","No activity yet":"Chưa có hoạt động","Verified sales will appear here.":"Doanh số đã xác minh sẽ xuất hiện ở đây.","Request a payout":"Yêu cầu thanh toán","Amount (KSh)":"Số tiền (KSh)","Payout method":"Phương thức thanh toán","M-Pesa email":"Email M-Pesa","Submit request":"Gửi yêu cầu","My Requests":"Yêu cầu của tôi","Awaiting review":"Đang chờ xem xét","My Shop":"Cửa hàng của tôi","Manage your shop and the products you sell.":"Quản lý cửa hàng và sản phẩm bạn bán.","Shop Details":"Chi tiết cửa hàng","Shop Name":"Tên cửa hàng","Shop Description":"Mô tả cửa hàng","Save Shop Details":"Lưu chi tiết cửa hàng","Shop subscription":"Đăng ký cửa hàng","Shop Orders":"Đơn hàng cửa hàng","My Products":"Sản phẩm của tôi","No products yet":"Chưa có sản phẩm","Add Product":"Thêm sản phẩm","Product Name":"Tên sản phẩm","Price (KSh)":"Giá (KSh)","Stock Quantity":"Số lượng tồn kho","Product Image":"Hình ảnh sản phẩm","Product Category":"Danh mục sản phẩm","Refresh Products":"Làm mới sản phẩm","Add a New Product":"Thêm sản phẩm mới","Edit Product":"Chỉnh sửa sản phẩm"},
  pl: {"My Wallet":"Mój portfel","YOUR SALES BALANCE":"SALDO SPRZEDAŻY","You keep 100% of your verified sales.":"Zachowujesz 100% zweryfikowanej sprzedaży.","Refresh wallet":"Odśwież portfel","Activity":"Aktywność","Transaction history":"Historia transakcji","No activity yet":"Brak aktywności","Verified sales will appear here.":"Zweryfikowana sprzedaż pojawi się tutaj.","Request a payout":"Poproś o wypłatę","Amount (KSh)":"Kwota (KSh)","Payout method":"Metoda wypłaty","M-Pesa email":"E-mail M-Pesa","Submit request":"Wyślij prośbę","My Requests":"Moje prośby","Awaiting review":"Oczekuje na sprawdzenie","My Shop":"Mój sklep","Manage your shop and the products you sell.":"Zarządzaj sklepem i sprzedawanymi produktami.","Shop Details":"Szczegóły sklepu","Shop Name":"Nazwa sklepu","Shop Description":"Opis sklepu","Save Shop Details":"Zapisz szczegóły sklepu","Shop subscription":"Subskrypcja sklepu","Shop Orders":"Zamówienia sklepu","My Products":"Moje produkty","No products yet":"Brak produktów","Add Product":"Dodaj produkt","Product Name":"Nazwa produktu","Price (KSh)":"Cena (KSh)","Stock Quantity":"Ilość w magazynie","Product Image":"Zdjęcie produktu","Product Category":"Kategoria produktu","Refresh Products":"Odśwież produkty","Add a New Product":"Dodaj nowy produkt","Edit Product":"Edytuj produkt"},
  uk: {"My Wallet":"Мій гаманець","YOUR SALES BALANCE":"БАЛАНС ПРОДАЖІВ","You keep 100% of your verified sales.":"Ви отримуєте 100% підтверджених продажів.","Refresh wallet":"Оновити гаманець","Activity":"Активність","Transaction history":"Історія транзакцій","No activity yet":"Поки немає активності","Verified sales will appear here.":"Підтверджені продажі з’являться тут.","Request a payout":"Запросити виплату","Amount (KSh)":"Сума (KSh)","Payout method":"Спосіб виплати","M-Pesa email":"Електронна пошта M-Pesa","Submit request":"Надіслати запит","My Requests":"Мої запити","Awaiting review":"Очікує перевірки","My Shop":"Мій магазин","Manage your shop and the products you sell.":"Керуйте магазином і товарами, які продаєте.","Shop Details":"Дані магазину","Shop Name":"Назва магазину","Shop Description":"Опис магазину","Save Shop Details":"Зберегти дані магазину","Shop subscription":"Підписка магазину","Shop Orders":"Замовлення магазину","My Products":"Мої товари","No products yet":"Поки немає товарів","Add Product":"Додати товар","Product Name":"Назва товару","Price (KSh)":"Ціна (KSh)","Stock Quantity":"Кількість на складі","Product Image":"Зображення товару","Product Category":"Категорія товару","Refresh Products":"Оновити товари","Add a New Product":"Додати новий товар","Edit Product":"Редагувати товар"},
  el: {"My Wallet":"Το πορτοφόλι μου","YOUR SALES BALANCE":"ΥΠΟΛΟΙΠΟ ΠΩΛΗΣΕΩΝ","You keep 100% of your verified sales.":"Κρατάτε το 100% των επαληθευμένων πωλήσεών σας.","Refresh wallet":"Ανανέωση πορτοφολιού","Activity":"Δραστηριότητα","Transaction history":"Ιστορικό συναλλαγών","No activity yet":"Δεν υπάρχει δραστηριότητα ακόμη","Verified sales will appear here.":"Οι επαληθευμένες πωλήσεις θα εμφανίζονται εδώ.","Request a payout":"Αίτημα πληρωμής","Amount (KSh)":"Ποσό (KSh)","Payout method":"Μέθοδος πληρωμής","M-Pesa email":"Email M-Pesa","Submit request":"Υποβολή αιτήματος","My Requests":"Τα αιτήματά μου","Awaiting review":"Σε αναμονή ελέγχου","My Shop":"Το κατάστημά μου","Manage your shop and the products you sell.":"Διαχειριστείτε το κατάστημα και τα προϊόντα σας.","Shop Details":"Στοιχεία καταστήματος","Shop Name":"Όνομα καταστήματος","Shop Description":"Περιγραφή καταστήματος","Save Shop Details":"Αποθήκευση στοιχείων","Shop subscription":"Συνδρομή καταστήματος","Shop Orders":"Παραγγελίες καταστήματος","My Products":"Τα προϊόντα μου","No products yet":"Δεν υπάρχουν προϊόντα ακόμη","Add Product":"Προσθήκη προϊόντος","Product Name":"Όνομα προϊόντος","Price (KSh)":"Τιμή (KSh)","Stock Quantity":"Ποσότητα αποθέματος","Product Image":"Εικόνα προϊόντος","Product Category":"Κατηγορία προϊόντος","Refresh Products":"Ανανέωση προϊόντων","Add a New Product":"Προσθήκη νέου προϊόντος","Edit Product":"Επεξεργασία προϊόντος"},
  sv: {"My Wallet":"Min plånbok","YOUR SALES BALANCE":"DITT FÖRSÄLJNINGSSALDO","You keep 100% of your verified sales.":"Du behåller 100 % av din verifierade försäljning.","Refresh wallet":"Uppdatera plånboken","Activity":"Aktivitet","Transaction history":"Transaktionshistorik","No activity yet":"Ingen aktivitet ännu","Verified sales will appear here.":"Verifierad försäljning visas här.","Request a payout":"Begär utbetalning","Amount (KSh)":"Belopp (KSh)","Payout method":"Utbetalningsmetod","M-Pesa email":"M-Pesa-e-post","Submit request":"Skicka begäran","My Requests":"Mina förfrågningar","Awaiting review":"Väntar på granskning","My Shop":"Min butik","Manage your shop and the products you sell.":"Hantera din butik och produkterna du säljer.","Shop Details":"Butiksuppgifter","Shop Name":"Butiksnamn","Shop Description":"Butiksbeskrivning","Save Shop Details":"Spara butiksuppgifter","Shop subscription":"Butiksprenumeration","Shop Orders":"Butiksbeställningar","My Products":"Mina produkter","No products yet":"Inga produkter ännu","Add Product":"Lägg till produkt","Product Name":"Produktnamn","Price (KSh)":"Pris (KSh)","Stock Quantity":"Lagerantal","Product Image":"Produktbild","Product Category":"Produktkategori","Refresh Products":"Uppdatera produkter","Add a New Product":"Lägg till ny produkt","Edit Product":"Redigera produkt"}
};

const CORE_TRANSLATIONS: Record<string, Record<string, string>> = {
  so: {"Home":"Hoy","Login":"Gal","Register":"Isdiiwaangeli","Categories":"Qaybaha","See All":"Dhammaan eeg","Refresh":"Cusboonaysii","Add to cart":"Ku dar dambiisha","Your Cart":"Gaarigayga","Your cart is empty.":"Dambiishaadu waa madhan tahay.","Total":"Wadarta","My Account":"Akoonkayga","My Shop":"Dukaankayga","My Orders":"Dalabyadayda","My Favorites":"Waxyaabaha aan jeclahay","Search sweets...":"Raadi macmacaan...","Password":"Furaha sirta ah","Email address":"Cinwaanka iimaylka","Full name":"Magaca oo buuxa","Seller":"Iibiye","Customer":"Macaamiil","Edit":"Wax ka beddel","Delete":"Tirtir","Save Changes":"Kaydi isbeddellada","Cancel Editing":"Jooji wax ka beddelka","Description":"Sharaxaad","Stock":"Kaydka","Payment Method":"Habka lacag-bixinta","Secure Payment":"Lacag-bixin ammaan ah","Shop Status":"Xaaladda dukaanka","Sweet Deals":"Dalabyo Macaan","Discover sweets you will love":"Soo hel macmacaan aad jeclaan doonto","Shop Now":"Hadda Iibso","Popular Products":"Alaabooyinka Caanka ah","No products found yet.":"Weli wax alaab ah lama helin.","Welcome back":"Ku soo dhawoow","Create your account":"Samee akoonkaaga","Already have an account?":"Hore akoon ma u leedahay?"},
  ar: {"Home":"الرئيسية","Login":"تسجيل الدخول","Register":"إنشاء حساب","Categories":"الفئات","See All":"عرض الكل","Refresh":"تحديث","Add to cart":"أضف إلى السلة","Your Cart":"سلة التسوق","Your cart is empty.":"سلتك فارغة.","Total":"الإجمالي","My Account":"حسابي","My Shop":"متجري","My Orders":"طلباتي","My Favorites":"المفضلة","Search sweets...":"ابحث عن الحلويات...","Password":"كلمة المرور","Email address":"البريد الإلكتروني","Full name":"الاسم الكامل","Seller":"بائع","Customer":"عميل","Edit":"تعديل","Delete":"حذف","Save Changes":"حفظ التغييرات","Cancel Editing":"إلغاء التعديل","Description":"الوصف","Stock":"المخزون","Payment Method":"طريقة الدفع","Secure Payment":"دفع آمن","Shop Status":"حالة المتجر","Sweet Deals":"عروض حلوة","Discover sweets you will love":"اكتشف حلويات ستحبها","Shop Now":"تسوق الآن","Popular Products":"المنتجات الشائعة","No products found yet.":"لم يتم العثور على منتجات بعد.","Welcome back":"مرحبًا بعودتك","Create your account":"أنشئ حسابك","Already have an account?":"هل لديك حساب بالفعل؟"},
  sw: {"Home":"Nyumbani","Login":"Ingia","Register":"Jisajili","Categories":"Aina","See All":"Tazama zote","Refresh":"Onyesha upya","Add to cart":"Ongeza kwenye kikapu","Your Cart":"Kikapu changu","Your cart is empty.":"Kikapu chako hakina kitu.","Total":"Jumla","My Account":"Akaunti yangu","My Shop":"Duka langu","My Orders":"Maagizo yangu","My Favorites":"Vipendwa vyangu","Search sweets...":"Tafuta vitamu...","Password":"Nenosiri","Email address":"Barua pepe","Full name":"Jina kamili","Seller":"Muuzaji","Customer":"Mteja","Edit":"Hariri","Delete":"Futa","Save Changes":"Hifadhi mabadiliko","Cancel Editing":"Ghairi kuhariri","Description":"Maelezo","Stock":"Hisa","Payment Method":"Njia ya malipo","Secure Payment":"Malipo salama","Shop Status":"Hali ya duka","Sweet Deals":"Ofa za Punguzo","Discover sweets you will love":"Gundua vitamu utakavyovipenda","Shop Now":"Nunua Sasa","Popular Products":"Bidhaa Maarufu","No products found yet.":"Hakuna bidhaa zilizopatikana bado.","Welcome back":"Karibu tena","Create your account":"Fungua akaunti yako","Already have an account?":"Tayari una akaunti?"},
  fr: {"Home":"Accueil","Login":"Connexion","Register":"S’inscrire","Categories":"Catégories","See All":"Tout voir","Refresh":"Actualiser","Add to cart":"Ajouter au panier","Your Cart":"Mon panier","Your cart is empty.":"Votre panier est vide.","Total":"Total","My Account":"Mon compte","My Shop":"Ma boutique","My Orders":"Mes commandes","My Favorites":"Mes favoris","Search sweets...":"Rechercher des douceurs...","Password":"Mot de passe","Email address":"Adresse e-mail","Full name":"Nom complet","Seller":"Vendeur","Customer":"Client","Edit":"Modifier","Delete":"Supprimer","Save Changes":"Enregistrer","Cancel Editing":"Annuler la modification","Description":"Description","Stock":"Stock","Payment Method":"Mode de paiement","Secure Payment":"Paiement sécurisé","Shop Status":"Statut de la boutique","Sweet Deals":"Offres gourmandes","Discover sweets you will love":"Découvrez des douceurs que vous allez aimer","Shop Now":"Acheter maintenant","Popular Products":"Produits populaires","No products found yet.":"Aucun produit trouvé pour le moment.","Welcome back":"Bon retour","Create your account":"Créez votre compte","Already have an account?":"Vous avez déjà un compte ?"},
  es: {"Home":"Inicio","Login":"Iniciar sesión","Register":"Registrarse","Categories":"Categorías","See All":"Ver todo","Refresh":"Actualizar","Add to cart":"Añadir al carrito","Your Cart":"Mi carrito","Your cart is empty.":"Tu carrito está vacío.","Total":"Total","My Account":"Mi cuenta","My Shop":"Mi tienda","My Orders":"Mis pedidos","My Favorites":"Mis favoritos","Search sweets...":"Buscar dulces...","Password":"Contraseña","Email address":"Correo electrónico","Full name":"Nombre completo","Seller":"Vendedor","Customer":"Cliente","Edit":"Editar","Delete":"Eliminar","Save Changes":"Guardar cambios","Cancel Editing":"Cancelar edición","Description":"Descripción","Stock":"Existencias","Payment Method":"Método de pago","Secure Payment":"Pago seguro","Shop Status":"Estado de la tienda","Sweet Deals":"Ofertas dulces","Discover sweets you will love":"Descubre dulces que te encantarán","Shop Now":"Comprar ahora","Popular Products":"Productos populares","No products found yet.":"Aún no se encontraron productos.","Welcome back":"Bienvenido de nuevo","Create your account":"Crea tu cuenta","Already have an account?":"¿Ya tienes una cuenta?"},
  de: {"Home":"Startseite","Login":"Anmelden","Register":"Registrieren","Categories":"Kategorien","See All":"Alle anzeigen","Refresh":"Aktualisieren","Add to cart":"In den Warenkorb","Your Cart":"Mein Warenkorb","Your cart is empty.":"Dein Warenkorb ist leer.","Total":"Gesamt","My Account":"Mein Konto","My Shop":"Mein Shop","My Orders":"Meine Bestellungen","My Favorites":"Meine Favoriten","Search sweets...":"Süßes suchen...","Password":"Passwort","Email address":"E-Mail-Adresse","Full name":"Vollständiger Name","Seller":"Verkäufer","Customer":"Kunde","Edit":"Bearbeiten","Delete":"Löschen","Save Changes":"Änderungen speichern","Cancel Editing":"Bearbeiten abbrechen","Description":"Beschreibung","Stock":"Bestand","Payment Method":"Zahlungsmethode","Secure Payment":"Sichere Zahlung","Shop Status":"Shop-Status","Sweet Deals":"Süße Angebote","Discover sweets you will love":"Entdecken Sie Süßigkeiten, die Sie lieben werden","Shop Now":"Jetzt einkaufen","Popular Products":"Beliebte Produkte","No products found yet.":"Noch keine Produkte gefunden.","Welcome back":"Willkommen zurück","Create your account":"Erstellen Sie Ihr Konto","Already have an account?":"Haben Sie bereits ein Konto?"},
  it: {"Home":"Home","Login":"Accedi","Register":"Registrati","Categories":"Categorie","See All":"Vedi tutto","Refresh":"Aggiorna","Add to cart":"Aggiungi al carrello","Your Cart":"Il mio carrello","Your cart is empty.":"Il carrello è vuoto.","Total":"Totale","My Account":"Il mio account","My Shop":"Il mio negozio","My Orders":"I miei ordini","My Favorites":"I miei preferiti","Search sweets...":"Cerca dolci...","Password":"Password","Email address":"Indirizzo email","Full name":"Nome completo","Seller":"Venditore","Customer":"Cliente","Edit":"Modifica","Delete":"Elimina","Save Changes":"Salva modifiche","Cancel Editing":"Annulla modifica","Description":"Descrizione","Stock":"Scorte","Payment Method":"Metodo di pagamento","Secure Payment":"Pagamento sicuro","Shop Status":"Stato del negozio","Sweet Deals":"Offerte dolci","Discover sweets you will love":"Scopri i dolci che amerai","Shop Now":"Acquista ora","Popular Products":"Prodotti popolari","No products found yet.":"Nessun prodotto trovato per ora.","Welcome back":"Bentornato","Create your account":"Crea il tuo account","Already have an account?":"Hai già un account?"},
  pt: {"Home":"Início","Login":"Entrar","Register":"Cadastrar","Categories":"Categorias","See All":"Ver tudo","Refresh":"Atualizar","Add to cart":"Adicionar ao carrinho","Your Cart":"Meu carrinho","Your cart is empty.":"Seu carrinho está vazio.","Total":"Total","My Account":"Minha conta","My Shop":"Minha loja","My Orders":"Meus pedidos","My Favorites":"Meus favoritos","Search sweets...":"Buscar doces...","Password":"Senha","Email address":"Endereço de e-mail","Full name":"Nome completo","Seller":"Vendedor","Customer":"Cliente","Edit":"Editar","Delete":"Excluir","Save Changes":"Salvar alterações","Cancel Editing":"Cancelar edição","Description":"Descrição","Stock":"Estoque","Payment Method":"Forma de pagamento","Secure Payment":"Pagamento seguro","Shop Status":"Status da loja","Sweet Deals":"Ofertas doces","Discover sweets you will love":"Descubra doces que você vai adorar","Shop Now":"Comprar agora","Popular Products":"Produtos populares","No products found yet.":"Nenhum produto encontrado ainda.","Welcome back":"Bem-vindo de volta","Create your account":"Crie sua conta","Already have an account?":"Já tem uma conta?"},
  tr: {"Home":"Ana sayfa","Login":"Giriş yap","Register":"Kayıt ol","Categories":"Kategoriler","See All":"Tümünü gör","Refresh":"Yenile","Add to cart":"Sepete ekle","Your Cart":"Sepetim","Your cart is empty.":"Sepetiniz boş.","Total":"Toplam","My Account":"Hesabım","My Shop":"Mağazam","My Orders":"Siparişlerim","My Favorites":"Favorilerim","Search sweets...":"Tatlı ara...","Password":"Şifre","Email address":"E-posta adresi","Full name":"Ad soyad","Seller":"Satıcı","Customer":"Müşteri","Edit":"Düzenle","Delete":"Sil","Save Changes":"Değişiklikleri kaydet","Cancel Editing":"Düzenlemeyi iptal et","Description":"Açıklama","Stock":"Stok","Payment Method":"Ödeme yöntemi","Secure Payment":"Güvenli ödeme","Shop Status":"Mağaza durumu","Sweet Deals":"Tatlı Fırsatlar","Discover sweets you will love":"Seveceğiniz tatlıları keşfedin","Shop Now":"Şimdi Alışveriş Yap","Popular Products":"Popüler Ürünler","No products found yet.":"Henüz ürün bulunamadı.","Welcome back":"Tekrar hoş geldiniz","Create your account":"Hesabınızı oluşturun","Already have an account?":"Zaten hesabınız var mı?"},
  id: {"Home":"Beranda","Login":"Masuk","Register":"Daftar","Categories":"Kategori","See All":"Lihat semua","Refresh":"Muat ulang","Add to cart":"Tambah ke keranjang","Your Cart":"Keranjang saya","Your cart is empty.":"Keranjang Anda kosong.","Total":"Total","My Account":"Akun saya","My Shop":"Toko saya","My Orders":"Pesanan saya","My Favorites":"Favorit saya","Search sweets...":"Cari makanan manis...","Password":"Kata sandi","Email address":"Alamat email","Full name":"Nama lengkap","Seller":"Penjual","Customer":"Pelanggan","Edit":"Edit","Delete":"Hapus","Save Changes":"Simpan perubahan","Cancel Editing":"Batalkan edit","Description":"Deskripsi","Stock":"Stok","Payment Method":"Metode pembayaran","Secure Payment":"Pembayaran aman","Shop Status":"Status toko","Sweet Deals":"Promo Manis","Discover sweets you will love":"Temukan camilan manis yang Anda sukai","Shop Now":"Belanja Sekarang","Popular Products":"Produk Populer","No products found yet.":"Belum ada produk ditemukan.","Welcome back":"Selamat datang kembali","Create your account":"Buat akun Anda","Already have an account?":"Sudah punya akun?"},
  nl: {"Home":"Startpagina","Login":"Inloggen","Register":"Registreren","Categories":"Categorieën","See All":"Alles bekijken","Refresh":"Vernieuwen","Add to cart":"Toevoegen aan winkelwagen","Your Cart":"Mijn winkelwagen","Your cart is empty.":"Je winkelwagen is leeg.","Total":"Totaal","My Account":"Mijn account","My Shop":"Mijn winkel","My Orders":"Mijn bestellingen","My Favorites":"Mijn favorieten","Search sweets...":"Zoek zoetigheden...","Password":"Wachtwoord","Email address":"E-mailadres","Full name":"Volledige naam","Seller":"Verkoper","Customer":"Klant","Edit":"Bewerken","Delete":"Verwijderen","Save Changes":"Wijzigingen opslaan","Cancel Editing":"Bewerken annuleren","Description":"Beschrijving","Stock":"Voorraad","Payment Method":"Betaalmethode","Secure Payment":"Veilig betalen","Shop Status":"Winkelstatus","Sweet Deals":"Zoete aanbiedingen","Discover sweets you will love":"Ontdek lekkernijen waar je van zult houden","Shop Now":"Shop nu","Popular Products":"Populaire producten","No products found yet.":"Nog geen producten gevonden.","Welcome back":"Welkom terug","Create your account":"Maak je account aan","Already have an account?":"Heb je al een account?"},
  zh: {"Home":"首页","Login":"登录","Register":"注册","Categories":"分类","See All":"查看全部","Refresh":"刷新","Add to cart":"加入购物车","Your Cart":"我的购物车","Your cart is empty.":"购物车为空。","Total":"总计","My Account":"我的账户","My Shop":"我的店铺","My Orders":"我的订单","My Favorites":"我的收藏","Search sweets...":"搜索甜品...","Password":"密码","Email address":"电子邮箱","Full name":"全名","Seller":"卖家","Customer":"顾客","Edit":"编辑","Delete":"删除","Save Changes":"保存更改","Cancel Editing":"取消编辑","Description":"描述","Stock":"库存","Payment Method":"付款方式","Secure Payment":"安全支付","Shop Status":"店铺状态","Sweet Deals":"甜蜜优惠","Discover sweets you will love":"发现你会喜欢的甜品","Shop Now":"立即购物","Popular Products":"热门商品","No products found yet.":"暂未找到商品。","Welcome back":"欢迎回来","Create your account":"创建您的账户","Already have an account?":"已经有账户了吗？"},
  ja: {"Home":"ホーム","Login":"ログイン","Register":"登録","Categories":"カテゴリー","See All":"すべて見る","Refresh":"更新","Add to cart":"カートに追加","Your Cart":"カート","Your cart is empty.":"カートは空です。","Total":"合計","My Account":"マイアカウント","My Shop":"マイショップ","My Orders":"注文履歴","My Favorites":"お気に入り","Search sweets...":"スイーツを検索...","Password":"パスワード","Email address":"メールアドレス","Full name":"氏名","Seller":"販売者","Customer":"お客様","Edit":"編集","Delete":"削除","Save Changes":"変更を保存","Cancel Editing":"編集をキャンセル","Description":"説明","Stock":"在庫","Payment Method":"支払い方法","Secure Payment":"安全な決済","Shop Status":"ショップの状態","Sweet Deals":"スイーツのお得情報","Discover sweets you will love":"お気に入りのスイーツを見つけましょう","Shop Now":"今すぐ購入","Popular Products":"人気商品","No products found yet.":"商品はまだありません。","Welcome back":"お帰りなさい","Create your account":"アカウントを作成","Already have an account?":"すでにアカウントをお持ちですか？"},
  ko: {"Home":"홈","Login":"로그인","Register":"가입하기","Categories":"카테고리","See All":"모두 보기","Refresh":"새로고침","Add to cart":"장바구니에 담기","Your Cart":"내 장바구니","Your cart is empty.":"장바구니가 비어 있습니다.","Total":"합계","My Account":"내 계정","My Shop":"내 상점","My Orders":"내 주문","My Favorites":"즐겨찾기","Search sweets...":"달콤한 상품 검색...","Password":"비밀번호","Email address":"이메일 주소","Full name":"이름","Seller":"판매자","Customer":"고객","Edit":"수정","Delete":"삭제","Save Changes":"변경 사항 저장","Cancel Editing":"편집 취소","Description":"설명","Stock":"재고","Payment Method":"결제 방법","Secure Payment":"안전한 결제","Shop Status":"상점 상태","Sweet Deals":"달콤한 특가","Discover sweets you will love":"마음에 드는 디저트를 찾아보세요","Shop Now":"지금 쇼핑하기","Popular Products":"인기 상품","No products found yet.":"아직 상품이 없습니다.","Welcome back":"다시 오신 것을 환영합니다","Create your account":"계정을 만드세요","Already have an account?":"이미 계정이 있으신가요?"},
  hi: {"Home":"होम","Login":"लॉग इन","Register":"रजिस्टर करें","Categories":"श्रेणियाँ","See All":"सभी देखें","Refresh":"रीफ़्रेश","Add to cart":"कार्ट में जोड़ें","Your Cart":"मेरा कार्ट","Your cart is empty.":"आपका कार्ट खाली है।","Total":"कुल","My Account":"मेरा खाता","My Shop":"मेरी दुकान","My Orders":"मेरे ऑर्डर","My Favorites":"मेरी पसंद","Search sweets...":"मिठाइयाँ खोजें...","Password":"पासवर्ड","Email address":"ईमेल पता","Full name":"पूरा नाम","Seller":"विक्रेता","Customer":"ग्राहक","Edit":"संपादित करें","Delete":"हटाएँ","Save Changes":"बदलाव सहेजें","Cancel Editing":"संपादन रद्द करें","Description":"विवरण","Stock":"स्टॉक","Payment Method":"भुगतान का तरीका","Secure Payment":"सुरक्षित भुगतान","Shop Status":"दुकान की स्थिति","Sweet Deals":"मीठे ऑफ़र","Discover sweets you will love":"ऐसी मिठाइयाँ खोजें जो आपको पसंद आएँगी","Shop Now":"अभी खरीदें","Popular Products":"लोकप्रिय उत्पाद","No products found yet.":"अभी तक कोई उत्पाद नहीं मिला।","Welcome back":"वापसी पर स्वागत है","Create your account":"अपना खाता बनाएँ","Already have an account?":"क्या आपका पहले से खाता है?"},
  ru: {"Home":"Главная","Login":"Войти","Register":"Регистрация","Categories":"Категории","See All":"Смотреть все","Refresh":"Обновить","Add to cart":"В корзину","Your Cart":"Корзина","Your cart is empty.":"Ваша корзина пуста.","Total":"Итого","My Account":"Мой аккаунт","My Shop":"Мой магазин","My Orders":"Мои заказы","My Favorites":"Избранное","Search sweets...":"Поиск сладостей...","Password":"Пароль","Email address":"Электронная почта","Full name":"Полное имя","Seller":"Продавец","Customer":"Покупатель","Edit":"Изменить","Delete":"Удалить","Save Changes":"Сохранить изменения","Cancel Editing":"Отменить редактирование","Description":"Описание","Stock":"Запас","Payment Method":"Способ оплаты","Secure Payment":"Безопасная оплата","Shop Status":"Статус магазина","Sweet Deals":"Сладкие предложения","Discover sweets you will love":"Откройте для себя сладости, которые вам понравятся","Shop Now":"Купить сейчас","Popular Products":"Популярные товары","No products found yet.":"Товары пока не найдены.","Welcome back":"С возвращением","Create your account":"Создайте аккаунт","Already have an account?":"Уже есть аккаунт?"},
  ur: {"Home":"ہوم","Login":"لاگ اِن","Register":"رجسٹر کریں","Categories":"اقسام","See All":"سب دیکھیں","Refresh":"ریفریش","Add to cart":"کارٹ میں شامل کریں","Your Cart":"میری ٹوکری","Your cart is empty.":"آپ کی ٹوکری خالی ہے۔","Total":"کل","My Account":"میرا اکاؤنٹ","My Shop":"میری دکان","My Orders":"میرے آرڈرز","My Favorites":"پسندیدہ","Search sweets...":"مٹھائیاں تلاش کریں...","Password":"پاس ورڈ","Email address":"ای میل ایڈریس","Full name":"پورا نام","Seller":"فروخت کنندہ","Customer":"گاہک","Edit":"ترمیم","Delete":"حذف کریں","Save Changes":"تبدیلیاں محفوظ کریں","Cancel Editing":"ترمیم منسوخ کریں","Description":"تفصیل","Stock":"اسٹاک","Payment Method":"ادائیگی کا طریقہ","Secure Payment":"محفوظ ادائیگی","Shop Status":"دکان کی حالت","Sweet Deals":"میٹھی پیشکشیں","Discover sweets you will love":"اپنی پسندیدہ مٹھائیاں دریافت کریں","Shop Now":"ابھی خریدیں","Popular Products":"مقبول مصنوعات","No products found yet.":"ابھی تک کوئی پروڈکٹ نہیں ملی۔","Welcome back":"واپس آنے پر خوش آمدید","Create your account":"اپنا اکاؤنٹ بنائیں","Already have an account?":"کیا آپ کا پہلے سے اکاؤنٹ ہے؟"},
  fa: {"Home":"خانه","Login":"ورود","Register":"ثبت‌نام","Categories":"دسته‌بندی‌ها","See All":"مشاهده همه","Refresh":"تازه‌سازی","Add to cart":"افزودن به سبد","Your Cart":"سبد خرید من","Your cart is empty.":"سبد خرید شما خالی است.","Total":"مجموع","My Account":"حساب من","My Shop":"فروشگاه من","My Orders":"سفارش‌های من","My Favorites":"علاقه‌مندی‌ها","Search sweets...":"جستجوی شیرینی...","Password":"رمز عبور","Email address":"ایمیل","Full name":"نام کامل","Seller":"فروشنده","Customer":"مشتری","Edit":"ویرایش","Delete":"حذف","Save Changes":"ذخیره تغییرات","Cancel Editing":"لغو ویرایش","Description":"توضیحات","Stock":"موجودی","Payment Method":"روش پرداخت","Secure Payment":"پرداخت امن","Shop Status":"وضعیت فروشگاه","Sweet Deals":"پیشنهادهای شیرین","Discover sweets you will love":"شیرینی‌هایی را کشف کنید که دوست خواهید داشت","Shop Now":"اکنون خرید کنید","Popular Products":"محصولات محبوب","No products found yet.":"هنوز محصولی یافت نشد.","Welcome back":"خوش آمدید","Create your account":"حساب خود را ایجاد کنید","Already have an account?":"از قبل حساب دارید؟"},
  ms: {"Home":"Laman utama","Login":"Log masuk","Register":"Daftar","Categories":"Kategori","See All":"Lihat semua","Refresh":"Muat semula","Add to cart":"Tambah ke troli","Your Cart":"Troli saya","Your cart is empty.":"Troli anda kosong.","Total":"Jumlah","My Account":"Akaun saya","My Shop":"Kedai saya","My Orders":"Pesanan saya","My Favorites":"Kegemaran saya","Search sweets...":"Cari manisan...","Password":"Kata laluan","Email address":"Alamat e-mel","Full name":"Nama penuh","Seller":"Penjual","Customer":"Pelanggan","Edit":"Edit","Delete":"Padam","Save Changes":"Simpan perubahan","Cancel Editing":"Batal suntingan","Description":"Penerangan","Stock":"Stok","Payment Method":"Kaedah pembayaran","Secure Payment":"Pembayaran selamat","Shop Status":"Status kedai","Sweet Deals":"Tawaran Manis","Discover sweets you will love":"Temui manisan yang pasti anda suka","Shop Now":"Beli Sekarang","Popular Products":"Produk Popular","No products found yet.":"Tiada produk ditemui lagi.","Welcome back":"Selamat kembali","Create your account":"Cipta akaun anda","Already have an account?":"Sudah mempunyai akaun?"},
  bn: {"Home":"হোম","Login":"লগইন","Register":"নিবন্ধন","Categories":"বিভাগ","See All":"সব দেখুন","Refresh":"রিফ্রেশ","Add to cart":"কার্টে যোগ করুন","Your Cart":"আমার কার্ট","Your cart is empty.":"আপনার কার্ট খালি।","Total":"মোট","My Account":"আমার অ্যাকাউন্ট","My Shop":"আমার দোকান","My Orders":"আমার অর্ডার","My Favorites":"প্রিয়","Search sweets...":"মিষ্টি খুঁজুন...","Password":"পাসওয়ার্ড","Email address":"ইমেইল ঠিকানা","Full name":"পুরো নাম","Seller":"বিক্রেতা","Customer":"ক্রেতা","Edit":"সম্পাদনা","Delete":"মুছুন","Save Changes":"পরিবর্তন সংরক্ষণ","Cancel Editing":"সম্পাদনা বাতিল","Description":"বর্ণনা","Stock":"মজুত","Payment Method":"পেমেন্ট পদ্ধতি","Secure Payment":"নিরাপদ পেমেন্ট","Shop Status":"দোকানের অবস্থা","Sweet Deals":"মিষ্টি অফার","Discover sweets you will love":"আপনার পছন্দের মিষ্টি খুঁজে নিন","Shop Now":"এখনই কিনুন","Popular Products":"জনপ্রিয় পণ্য","No products found yet.":"এখনও কোনো পণ্য পাওয়া যায়নি।","Welcome back":"ফিরে আসায় স্বাগতম","Create your account":"আপনার অ্যাকাউন্ট তৈরি করুন","Already have an account?":"আপনার কি আগে থেকেই অ্যাকাউন্ট আছে?"},
  am: {"Home":"መነሻ","Login":"ግባ","Register":"ይመዝገቡ","Categories":"ምድቦች","See All":"ሁሉንም ይመልከቱ","Refresh":"አድስ","Add to cart":"ወደ ጋሪ ጨምር","Your Cart":"የእኔ ጋሪ","Your cart is empty.":"ጋሪዎ ባዶ ነው።","Total":"ጠቅላላ","My Account":"የእኔ መለያ","My Shop":"የእኔ ሱቅ","My Orders":"ትዕዛዞቼ","My Favorites":"ተወዳጆቼ","Search sweets...":"ጣፋጮችን ፈልግ...","Password":"የይለፍ ቃል","Email address":"ኢሜይል","Full name":"ሙሉ ስም","Seller":"ሻጭ","Customer":"ደንበኛ","Edit":"አርትዕ","Delete":"ሰርዝ","Save Changes":"ለውጦችን አስቀምጥ","Cancel Editing":"አርትዕን ሰርዝ","Description":"መግለጫ","Stock":"ክምችት","Payment Method":"የክፍያ ዘዴ","Secure Payment":"ደህንነቱ የተጠበቀ ክፍያ","Shop Status":"የሱቅ ሁኔታ","Sweet Deals":"ጣፋጭ ቅናሾች","Discover sweets you will love":"የሚወዷቸውን ጣፋጮች ያግኙ","Shop Now":"አሁን ይግዙ","Popular Products":"ተወዳጅ ምርቶች","No products found yet.":"እስካሁን ምንም ምርት አልተገኘም።","Welcome back":"እንኳን በደህና ተመለሱ","Create your account":"መለያዎን ይፍጠሩ","Already have an account?":"አስቀድመው መለያ አለዎት?"},
  ha: {"Home":"Gida","Login":"Shiga","Register":"Yi rajista","Categories":"Rukuni","See All":"Duba duka","Refresh":"Sabunta","Add to cart":"Ƙara a kwando","Your Cart":"Kwandonka","Your cart is empty.":"Kwandonka babu komai.","Total":"Jimilla","My Account":"Asusuna","My Shop":"Shagona","My Orders":"Oda na","My Favorites":"Abubuwan so","Search sweets...":"Nemo kayan zaƙi...","Password":"Kalmar sirri","Email address":"Adireshin imel","Full name":"Cikakken suna","Seller":"Mai sayarwa","Customer":"Abokin ciniki","Edit":"Gyara","Delete":"Share","Save Changes":"Ajiye canje-canje","Cancel Editing":"Soke gyara","Description":"Bayani","Stock":"Haja","Payment Method":"Hanyar biya","Secure Payment":"Biya mai tsaro","Shop Status":"Matsayin shago","Sweet Deals":"Rangwamen Zaƙi","Discover sweets you will love":"Gano kayan zaƙi da za ka so","Shop Now":"Sayi Yanzu","Popular Products":"Shahararrun Kaya","No products found yet.":"Ba a sami kaya ba tukuna.","Welcome back":"Barka da dawowa","Create your account":"Ƙirƙiri asusunka","Already have an account?":"Kana da asusu tuni?"},
  yo: {"Home":"Ilé","Login":"Wọlé","Register":"Forúkọ sílẹ̀","Categories":"Àwọn ẹ̀ka","See All":"Wo gbogbo rẹ̀","Refresh":"Tún ṣe","Add to cart":"Fi kún àpò","Your Cart":"Àpò mi","Your cart is empty.":"Àpò rẹ ṣófo.","Total":"Àpapọ̀","My Account":"Àkọọ́lẹ̀ mi","My Shop":"Ṣọ́ọ̀bù mi","My Orders":"Àwọn àṣẹ mi","My Favorites":"Àwọn ayanfẹ́ mi","Search sweets...":"Wá àwọn adùn...","Password":"Ọ̀rọ̀ aṣínà","Email address":"Àdírẹ́sì í-meèlì","Full name":"Orúkọ kíkún","Seller":"Olùtajà","Customer":"Oníbàárà","Edit":"Ṣàtúnṣe","Delete":"Paarẹ́","Save Changes":"Fi ìyípadà pamọ́","Cancel Editing":"Fagilé àtúnṣe","Description":"Àpèjúwe","Stock":"Ọjà tó wà","Payment Method":"Ọ̀nà ìsanwó","Secure Payment":"Ìsanwó tó ní ààbò","Shop Status":"Ipò ṣọ́ọ̀bù","Sweet Deals":"Àwọn Àǹfààní Adùn","Discover sweets you will love":"Ṣàwárí àwọn adùn tí wàá fẹ́ràn","Shop Now":"Ràn Ní Báyìí","Popular Products":"Àwọn Ọjà Gbajúmọ̀","No products found yet.":"A kò tíì rí ọjà kankan.","Welcome back":"Ẹ kú àbọ̀ padà","Create your account":"Ṣẹ̀dá àkọọ́lẹ̀ rẹ","Already have an account?":"Ṣé o ti ní àkọọ́lẹ̀ tẹ́lẹ̀?"},
  th: {"Home":"หน้าหลัก","Login":"เข้าสู่ระบบ","Register":"สมัครสมาชิก","Categories":"หมวดหมู่","See All":"ดูทั้งหมด","Refresh":"รีเฟรช","Add to cart":"เพิ่มลงรถเข็น","Your Cart":"รถเข็นของฉัน","Your cart is empty.":"รถเข็นของคุณว่างเปล่า","Total":"รวม","My Account":"บัญชีของฉัน","My Shop":"ร้านค้าของฉัน","My Orders":"คำสั่งซื้อของฉัน","My Favorites":"รายการโปรด","Search sweets...":"ค้นหาขนมหวาน...","Password":"รหัสผ่าน","Email address":"อีเมล","Full name":"ชื่อเต็ม","Seller":"ผู้ขาย","Customer":"ลูกค้า","Edit":"แก้ไข","Delete":"ลบ","Save Changes":"บันทึกการเปลี่ยนแปลง","Cancel Editing":"ยกเลิกการแก้ไข","Description":"คำอธิบาย","Stock":"สต็อก","Payment Method":"วิธีชำระเงิน","Secure Payment":"ชำระเงินอย่างปลอดภัย","Shop Status":"สถานะร้านค้า","Sweet Deals":"ข้อเสนอแสนหวาน","Discover sweets you will love":"ค้นพบขนมหวานที่คุณจะหลงรัก","Shop Now":"ช้อปเลย","Popular Products":"สินค้ายอดนิยม","No products found yet.":"ยังไม่พบสินค้า","Welcome back":"ยินดีต้อนรับกลับมา","Create your account":"สร้างบัญชีของคุณ","Already have an account?":"มีบัญชีอยู่แล้วหรือไม่?"},
  vi: {"Home":"Trang chủ","Login":"Đăng nhập","Register":"Đăng ký","Categories":"Danh mục","See All":"Xem tất cả","Refresh":"Làm mới","Add to cart":"Thêm vào giỏ","Your Cart":"Giỏ hàng của tôi","Your cart is empty.":"Giỏ hàng của bạn đang trống.","Total":"Tổng cộng","My Account":"Tài khoản của tôi","My Shop":"Cửa hàng của tôi","My Orders":"Đơn hàng của tôi","My Favorites":"Yêu thích","Search sweets...":"Tìm đồ ngọt...","Password":"Mật khẩu","Email address":"Địa chỉ email","Full name":"Họ và tên","Seller":"Người bán","Customer":"Khách hàng","Edit":"Sửa","Delete":"Xóa","Save Changes":"Lưu thay đổi","Cancel Editing":"Hủy chỉnh sửa","Description":"Mô tả","Stock":"Hàng tồn","Payment Method":"Phương thức thanh toán","Secure Payment":"Thanh toán an toàn","Shop Status":"Trạng thái cửa hàng","Sweet Deals":"Ưu đãi ngọt ngào","Discover sweets you will love":"Khám phá món ngọt bạn sẽ yêu thích","Shop Now":"Mua ngay","Popular Products":"Sản phẩm phổ biến","No products found yet.":"Chưa tìm thấy sản phẩm nào.","Welcome back":"Chào mừng bạn quay lại","Create your account":"Tạo tài khoản của bạn","Already have an account?":"Bạn đã có tài khoản?"},
  pl: {"Home":"Strona główna","Login":"Zaloguj się","Register":"Zarejestruj się","Categories":"Kategorie","See All":"Zobacz wszystkie","Refresh":"Odśwież","Add to cart":"Dodaj do koszyka","Your Cart":"Mój koszyk","Your cart is empty.":"Twój koszyk jest pusty.","Total":"Razem","My Account":"Moje konto","My Shop":"Mój sklep","My Orders":"Moje zamówienia","My Favorites":"Ulubione","Search sweets...":"Szukaj słodyczy...","Password":"Hasło","Email address":"Adres e-mail","Full name":"Imię i nazwisko","Seller":"Sprzedawca","Customer":"Klient","Edit":"Edytuj","Delete":"Usuń","Save Changes":"Zapisz zmiany","Cancel Editing":"Anuluj edycję","Description":"Opis","Stock":"Stan","Payment Method":"Metoda płatności","Secure Payment":"Bezpieczna płatność","Shop Status":"Status sklepu","Sweet Deals":"Słodkie okazje","Discover sweets you will love":"Odkryj słodycze, które pokochasz","Shop Now":"Kup teraz","Popular Products":"Popularne produkty","No products found yet.":"Nie znaleziono jeszcze produktów.","Welcome back":"Witamy ponownie","Create your account":"Utwórz konto","Already have an account?":"Masz już konto?"},
  uk: {"Home":"Головна","Login":"Увійти","Register":"Реєстрація","Categories":"Категорії","See All":"Переглянути все","Refresh":"Оновити","Add to cart":"Додати в кошик","Your Cart":"Мій кошик","Your cart is empty.":"Ваш кошик порожній.","Total":"Разом","My Account":"Мій обліковий запис","My Shop":"Мій магазин","My Orders":"Мої замовлення","My Favorites":"Обране","Search sweets...":"Шукати солодощі...","Password":"Пароль","Email address":"Електронна пошта","Full name":"Повне ім’я","Seller":"Продавець","Customer":"Покупець","Edit":"Редагувати","Delete":"Видалити","Save Changes":"Зберегти зміни","Cancel Editing":"Скасувати редагування","Description":"Опис","Stock":"Запас","Payment Method":"Спосіб оплати","Secure Payment":"Безпечна оплата","Shop Status":"Статус магазину","Sweet Deals":"Солодкі пропозиції","Discover sweets you will love":"Відкрийте солодощі, які вам сподобаються","Shop Now":"Купити зараз","Popular Products":"Популярні товари","No products found yet.":"Товарів поки не знайдено.","Welcome back":"З поверненням","Create your account":"Створіть обліковий запис","Already have an account?":"Уже маєте обліковий запис?"},
  el: {"Home":"Αρχική","Login":"Σύνδεση","Register":"Εγγραφή","Categories":"Κατηγορίες","See All":"Προβολή όλων","Refresh":"Ανανέωση","Add to cart":"Προσθήκη στο καλάθι","Your Cart":"Το καλάθι μου","Your cart is empty.":"Το καλάθι σας είναι άδειο.","Total":"Σύνολο","My Account":"Ο λογαριασμός μου","My Shop":"Το κατάστημά μου","My Orders":"Οι παραγγελίες μου","My Favorites":"Αγαπημένα","Search sweets...":"Αναζήτηση γλυκών...","Password":"Κωδικός πρόσβασης","Email address":"Διεύθυνση email","Full name":"Ονοματεπώνυμο","Seller":"Πωλητής","Customer":"Πελάτης","Edit":"Επεξεργασία","Delete":"Διαγραφή","Save Changes":"Αποθήκευση αλλαγών","Cancel Editing":"Ακύρωση επεξεργασίας","Description":"Περιγραφή","Stock":"Απόθεμα","Payment Method":"Τρόπος πληρωμής","Secure Payment":"Ασφαλής πληρωμή","Shop Status":"Κατάσταση καταστήματος","Sweet Deals":"Γλυκές προσφορές","Discover sweets you will love":"Ανακαλύψτε γλυκά που θα λατρέψετε","Shop Now":"Αγορά τώρα","Popular Products":"Δημοφιλή προϊόντα","No products found yet.":"Δεν βρέθηκαν ακόμη προϊόντα.","Welcome back":"Καλώς ήρθατε ξανά","Create your account":"Δημιουργήστε τον λογαριασμό σας","Already have an account?":"Έχετε ήδη λογαριασμό;"},
  sv: {"Home":"Hem","Login":"Logga in","Register":"Registrera","Categories":"Kategorier","See All":"Visa alla","Refresh":"Uppdatera","Add to cart":"Lägg i kundvagn","Your Cart":"Min kundvagn","Your cart is empty.":"Din kundvagn är tom.","Total":"Totalt","My Account":"Mitt konto","My Shop":"Min butik","My Orders":"Mina beställningar","My Favorites":"Mina favoriter","Search sweets...":"Sök sötsaker...","Password":"Lösenord","Email address":"E-postadress","Full name":"Fullständigt namn","Seller":"Säljare","Customer":"Kund","Edit":"Redigera","Delete":"Ta bort","Save Changes":"Spara ändringar","Cancel Editing":"Avbryt redigering","Description":"Beskrivning","Stock":"Lager","Payment Method":"Betalningsmetod","Secure Payment":"Säker betalning","Shop Status":"Butiksstatus","Sweet Deals":"Söta erbjudanden","Discover sweets you will love":"Upptäck godsaker du kommer att älska","Shop Now":"Handla nu","Popular Products":"Populära produkter","No products found yet.":"Inga produkter hittades ännu.","Welcome back":"Välkommen tillbaka","Create your account":"Skapa ditt konto","Already have an account?":"Har du redan ett konto?"},
};
// Other languages in the 30-language selector currently use the English fallback until their full phrase sets are added.
function AppContent() {
  const [session, setSession] = useState<Session | null>(null);
  const [language, setLanguage] = useState<string>('en');
  const [themeMode, setThemeMode] = useState<'purple' | 'white'>('purple');
  const Text = (props: React.ComponentProps<typeof RNText>) => <RNText {...props} />;
  useEffect(() => { AsyncStorage.getItem('imsiya:theme').then(saved => { if (saved === 'purple' || saved === 'white') setThemeMode(saved); else if (saved === 'black') { setThemeMode('purple'); AsyncStorage.setItem('imsiya:theme', 'purple').catch(() => {}); } }).catch(error => console.log('Theme preference restore failed:', error?.message || error)); }, []);
  const cycleThemeMode = () => { const next = themeMode === 'purple' ? 'white' : 'purple'; setThemeMode(next); AsyncStorage.setItem('imsiya:theme', next).catch(error => console.log('Theme preference save failed:', error?.message || error)); };
  const themePalette = themeMode === 'white' ? { page: '#FFFFFF', header: '#FFFFFF', headerText: '#4D078C', bottom: '#FFFFFF', border: '#E9E2F1', icon: '◐' } : { page: '#FAF8FC', header: '#4D078C', headerText: '#FFFFFF', bottom: '#FFFFFF', border: '#E9E2F1', icon: '◐' };
  const languageChangedByUser = useRef(false);
  const [languagePickerOpen, setLanguagePickerOpen] = useState(false);
  const [accountDeletionModalOpen, setAccountDeletionModalOpen] = useState(false);
  const [accountDeletionSubmitting, setAccountDeletionSubmitting] = useState(false);
  const [accountDeletionMessage, setAccountDeletionMessage] = useState('');
  const selectedLanguage = IMSIYA_LANGUAGES.find(item => item[0] === language) || IMSIYA_LANGUAGES[0];
  const tr = (somali: string, english: string) => PAYOUT_UI_TRANSLATIONS[language]?.[english] || (language === 'so' ? (CORE_TRANSLATIONS.so?.[english] || SHOP_WALLET_TRANSLATIONS.so?.[english] || somali) : (CORE_TRANSLATIONS[language]?.[english] || SHOP_WALLET_TRANSLATIONS[language]?.[english] || english));
  const localizedPayoutError = (message: unknown) => {
    const raw = String(message || '').trim();
    const normalized = raw.toLowerCase();
    const known: Array<{ match: string[]; so: string; sw: string; ar: string; en: string }> = [
      { match: ['geli lambar m-pesa kenya oo sax ah', 'valid kenyan m-pesa number'], so: 'Geli lambar M-Pesa Kenya oo sax ah (07… ama 254…).', sw: 'Weka nambari sahihi ya M-Pesa ya Kenya (07… au 254…).', ar: 'أدخل رقم M-Pesa كينيًا صحيحًا (07… أو 254…).', en: 'Enter a valid Kenyan M-Pesa number (07… or 254…).' },
      { match: ['your m-pesa payout number has not yet been verified'], so: 'Lambarkaaga M-Pesa weli IMSIYA ma xaqiijin.', sw: 'Nambari yako ya M-Pesa bado haijathibitishwa na IMSIYA.', ar: 'لم يتم التحقق من رقم M-Pesa الخاص بك من قبل IMSIYA بعد.', en: 'Your M-Pesa number has not yet been verified by IMSIYA.' },
      { match: ['verified cyzora payout channel does not match'], so: 'Lambarka M-Pesa iyo Cyzora channel isma waafaqaan. La xiriir IMSIYA.', sw: 'Nambari ya M-Pesa na chaneli ya Cyzora hazilingani. Wasiliana na IMSIYA.', ar: 'رقم M-Pesa وقناة Cyzora غير متطابقين. تواصل مع IMSIYA.', en: 'The M-Pesa number and Cyzora payout channel do not match. Contact IMSIYA.' },
      { match: ['cyzora balance is not enough'], so: 'Hadhaaga Cyzora kuma filna lacagta iyo khidmadda.', sw: 'Salio la Cyzora halitoshi kwa kiasi na ada.', ar: 'رصيد Cyzora لا يكفي للمبلغ والرسوم.', en: 'The Cyzora balance is not enough to cover the payout and fee.' },
      { match: ['this payout request is already being processed', 'already approved or submitted'], so: 'Codsigan hore ayaa loo ansixiyey ama loo farsamaynayaa. Hubi xaaladdiisa; ha ku celin.', sw: 'Ombi hili tayari limeidhinishwa au linachakatwa. Angalia hali yake; usilitume tena.', ar: 'تمت الموافقة على هذا الطلب أو تتم معالجته بالفعل. تحقق من حالته ولا ترسله مرة أخرى.', en: 'This request has already been approved or is processing. Check its status; do not submit it again.' },
      { match: ['only imsiya administrators can approve seller payouts'], so: 'Kaliya maamulka IMSIYA ayaa ansixin kara lacag-bixinta iibiyaha.', sw: 'Wasimamizi wa IMSIYA pekee ndio wanaoweza kuidhinisha malipo ya muuzaji.', ar: 'يمكن لمسؤولي IMSIYA فقط الموافقة على مدفوعات البائعين.', en: 'Only IMSIYA administrators can approve seller payouts.' },
    ];
    const found = known.find(item => item.match.some(part => normalized.includes(part)));
    if (found) return found[language as 'so' | 'sw' | 'ar' | 'en'] || found.en;
    if (language === 'en' && raw) return raw;
    return language === 'so' ? 'Lacag-bixinta lama ansixin karin. Fadlan hubi codsiga oo mar kale isku day.' : language === 'sw' ? 'Malipo hayakuweza kuidhinishwa. Tafadhali kagua ombi na ujaribu tena.' : language === 'ar' ? 'تعذرت الموافقة على عملية الدفع. يُرجى مراجعة الطلب والمحاولة مرة أخرى.' : 'Could not approve the payout. Please review the request and try again.';
  };
  const deliveryTr = (so: string, en: string, sw: string, ar: string) => language === 'so' ? so : language === 'sw' ? sw : language === 'ar' ? ar : en;
  const languageRef = useRef(language);
  languageRef.current = language;
  const shopApprovalMessageFor = (code: string) => code === 'so'
    ? 'Dukaanka waa inuu marka hore maamulka oggolaadaa.'
    : code === 'sw'
      ? 'Duka lazima kwanza liidhinishwe na msimamizi.'
      : code === 'ar'
        ? 'يجب أن يوافق المسؤول على المتجر أولاً.'
        : 'The shop must be approved by the administrator first.';
  const shopApprovalMessage = shopApprovalMessageFor(language);
  useEffect(() => { AsyncStorage.getItem('imsiya:language').then(saved => { if (!languageChangedByUser.current && saved && IMSIYA_LANGUAGES.some(item => item[0] === saved)) setLanguage(saved); }).catch(error => console.log('Language preference restore failed:', error?.message || error)); }, []);

  // Restore the persisted Supabase session whenever the app starts or returns from the background.
  useEffect(() => {
    let active = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return;
      setSession(nextSession);
      // Only navigation-changing auth events should redirect the user.
      // Token refreshes must not unexpectedly kick someone out of their current screen.
      if (event === 'INITIAL_SESSION' || event === 'SIGNED_IN') {
        if (nextSession) setScreen('home');
      } else if (event === 'SIGNED_OUT') {
        setProfileRole('');
        setScreen('home');
      }
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);
  const chooseLanguage = async (code: string) => { languageChangedByUser.current = true; languageRef.current = code; setLanguage(code); setLanguagePickerOpen(false); try { await AsyncStorage.setItem('imsiya:language', code); } catch (error: any) { console.log('Language preference save failed:', error?.message || error); } };

  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fullName, setFullName] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authMessage, setAuthMessage] = useState('');
  const [passwordRecoveryMode, setPasswordRecoveryMode] = useState(false);

  const [products, setProducts] = useState<Product[]>([]);
  const [productsLoading, setProductsLoading] = useState(false);
  const [productsLoadingMore, setProductsLoadingMore] = useState(false);
  const [productsPage, setProductsPage] = useState(0);
  const [productsHasMore, setProductsHasMore] = useState(true);
  const [productError, setProductError] = useState('');

  const [cart, setCart] = useState<CartItem[]>([]);
  const [deliveryName, setDeliveryName] = useState('');
  const [deliveryPhone, setDeliveryPhone] = useState('');
  const [deliveryCounty, setDeliveryCounty] = useState('');
  const [deliveryTown, setDeliveryTown] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryNotes, setDeliveryNotes] = useState('');
  const [localDataReadyForUser, setLocalDataReadyForUser] = useState<string | null>(null);

  const [expandedShopSection, setExpandedShopSection] = useState('');
  const [screen, setScreen] = useState<'home' | 'product-search' | 'subcategories' | 'category-products' | 'county-shops' | 'cart' | 'shop' | 'admin' | 'profile' | 'favorites' | 'orders' | 'seller-orders' | 'wallet' | 'product' | 'rewards' | 'advertisements' | 'cargo' | 'jobs'>('home');
  const [marketType, setMarketType] = useState<'cargo'|'job'>('cargo');
  const [marketRows, setMarketRows] = useState<any[]>([]);
  const [marketForm, setMarketForm] = useState(false);
  const [marketBusy, setMarketBusy] = useState(false);
  const [marketTitle, setMarketTitle] = useState('');
  const [marketDesc, setMarketDesc] = useState('');
  const [marketFrom, setMarketFrom] = useState('');
  const [marketTo, setMarketTo] = useState('');
  const [marketSkill, setMarketSkill] = useState('');
  const [marketExperience, setMarketExperience] = useState('');
  const [marketPay, setMarketPay] = useState('');
  const [marketContact, setMarketContact] = useState('');
  const [marketWhatsApp, setMarketWhatsApp] = useState('');
  const [marketPhone, setMarketPhone] = useState('');
  const [marketChatListing, setMarketChatListing] = useState<any>(null);
  const [marketMessages, setMarketMessages] = useState<any[]>([]);
  const [marketDraft, setMarketDraft] = useState('');
  const [cargoSection, setCargoSection] = useState<'requests'|'driver'|'offers'|'deliveries'|'tracking'>('requests');
  const [cargoVerifiedDrivers, setCargoVerifiedDrivers] = useState<any[]>([]);
  const [cargoWeight, setCargoWeight] = useState('');
  const [cargoVehicleNeeded, setCargoVehicleNeeded] = useState('any');
  const [cargoDriverName, setCargoDriverName] = useState('');
  const [cargoDriverPhone, setCargoDriverPhone] = useState('');
  const [cargoVehicleType, setCargoVehicleType] = useState('pickup');
  const [cargoVehicleRegistration, setCargoVehicleRegistration] = useState('');
  const [cargoCapacity, setCargoCapacity] = useState('');
  const [cargoServiceAreas, setCargoServiceAreas] = useState('');
  const [cargoDriverProfile, setCargoDriverProfile] = useState<any>(null);
  const [cargoOfferPrice, setCargoOfferPrice] = useState('');
  const [cargoOfferEta, setCargoOfferEta] = useState('');
  const [cargoOfferNote, setCargoOfferNote] = useState('');
  const [cargoOffers, setCargoOffers] = useState<any[]>([]);
  const [cargoOfferListing, setCargoOfferListing] = useState<any>(null);
  const [cargoBookings, setCargoBookings] = useState<any[]>([]);
  const [cargoPendingDrivers, setCargoPendingDrivers] = useState<any[]>([]);
  const [cargoImages, setCargoImages] = useState<{uri:string;mimeType:string}[]>([]);
  const [cargoRating, setCargoRating] = useState(5);
  const [cargoReviewText, setCargoReviewText] = useState('');
  const [cargoReviewedBookingIds, setCargoReviewedBookingIds] = useState<string[]>([]);
  const [cargoOfferDrivers, setCargoOfferDrivers] = useState<Record<string,any>>({});
  const [cargoTrackingLocations, setCargoTrackingLocations] = useState<Record<string,any>>({});
  const cargoGpsWatchRef = useRef<Location.LocationSubscription | null>(null);
  const cargoGpsSessionUserRef = useRef<string | null>(null);

  const [monthlyRewards, setMonthlyRewards] = useState<any[]>([]);
  const [rewardsLoading, setRewardsLoading] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [productImageViewerOpen, setProductImageViewerOpen] = useState(false);
  const [productImageViewerIndex, setProductImageViewerIndex] = useState(0);
  const [productReviews, setProductReviews] = useState<any[]>([]);
  const [productReviewsLoading, setProductReviewsLoading] = useState(false);
  const [reviewCanSubmit, setReviewCanSubmit] = useState(false);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewImages, setReviewImages] = useState<{ uri: string; mimeType: string }[]>([]);
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewMessage, setReviewMessage] = useState('');

  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [myOrders, setMyOrders] = useState<any[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [sellerOrders, setSellerOrders] = useState<any[]>([]);
  const [sellerOrdersLoading, setSellerOrdersLoading] = useState(false);
  const [profileRole, setProfileRole] = useState('');
  const isAdmin = ['admin', 'super_admin'].includes(profileRole);
  const [pendingSellers, setPendingSellers] = useState<any[]>([]);
  const [adminOrders, setAdminOrders] = useState<any[]>([]);
  const [adminSubscriptions, setAdminSubscriptions] = useState<any[]>([]);
  const [adminWallet, setAdminWallet] = useState<any[]>([]);
  const [adminSubscriptionRevenue, setAdminSubscriptionRevenue] = useState<any | null>(null);
  const [adminRevenueError, setAdminRevenueError] = useState('');
  const [adminLoading, setAdminLoading] = useState(false);

  const [category, setCategory] = useState('Dhammaan');
  const [categoryParentOpen, setCategoryParentOpen] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [selectedDiscoveryCountry, setSelectedDiscoveryCountry] = useState('Kenya');
  const [selectedDiscoveryCounty, setSelectedDiscoveryCounty] = useState('');
  const [discoveryCountyModalOpen, setDiscoveryCountyModalOpen] = useState(false);
  const [countyShopRows, setCountyShopRows] = useState<any[]>([]);
  const [countyShopsLoading, setCountyShopsLoading] = useState(false);
  const discoveryCountries = ['Kenya'];
  const shopCountries = ['Kenya'];

  const [shopName, setShopName] = useState('');
  const [shopDescription, setShopDescription] = useState('');
  const [shopPhone, setShopPhone] = useState('');
  const [shopCountry, setShopCountry] = useState('Kenya');
  const [shopCounty, setShopCounty] = useState('');
  const [shopCountyModalOpen, setShopCountyModalOpen] = useState(false);
  const kenyaCounties = ['Baringo', 'Bomet', 'Bungoma', 'Busia', 'Elgeyo-Marakwet', 'Embu', 'Garissa', 'Homa Bay', 'Isiolo', 'Kajiado', 'Kakamega', 'Kericho', 'Kiambu', 'Kilifi', 'Kirinyaga', 'Kisii', 'Kisumu', 'Kitui', 'Kwale', 'Laikipia', 'Lamu', 'Machakos', 'Makueni', 'Mandera', 'Marsabit', 'Meru', 'Migori', 'Mombasa', 'Murang’a', 'Nairobi', 'Nakuru', 'Nandi', 'Narok', 'Nyamira', 'Nyandarua', 'Nyeri', 'Samburu', 'Siaya', 'Taita-Taveta', 'Tana River', 'Tharaka-Nithi', 'Trans Nzoia', 'Turkana', 'Uasin Gishu', 'Vihiga', 'Wajir', 'West Pokot'];
  const [myShop, setMyShop] = useState<Shop | null>(null);
  const [shopSubscriptionNotifications, setShopSubscriptionNotifications] = useState<any[]>([]);
  const [selectedShopContact, setSelectedShopContact] = useState<{ shop_name: string; phone: string } | null>(null);
  const [selectedShopContactLoading, setSelectedShopContactLoading] = useState(false);

  const [shopLoading, setShopLoading] = useState(false);
  const [sellerLegalName, setSellerLegalName] = useState('');
  const [sellerIdentityDocumentType, setSellerIdentityDocumentType] = useState<'national_id' | 'passport'>('national_id');
  const [sellerIdentityFront, setSellerIdentityFront] = useState<{uri:string;mimeType:string;fileSize?:number} | null>(null);
  const [sellerIdentityBack, setSellerIdentityBack] = useState<{uri:string;mimeType:string;fileSize?:number} | null>(null);
  const [sellerIdentityVerification, setSellerIdentityVerification] = useState<any | null>(null);
  const [sellerIdentityUploading, setSellerIdentityUploading] = useState(false);
  const [pendingSellerVerifications, setPendingSellerVerifications] = useState<any[]>([]);
  useEffect(() => {
    let active = true;
    const loadIdentity = async () => {
      const userId = session?.user?.id;
      if (!userId) {
        setSellerIdentityVerification(null);
        setSellerLegalName('');
        setSellerIdentityFront(null);
        setSellerIdentityBack(null);
        return;
      }
      const { data, error } = await supabase
        .from('seller_identity_verifications')
        .select('user_id, legal_name, document_type, document_path, document_back_path, verification_status, submitted_at, rejection_reason')
        .eq('user_id', userId)
        .maybeSingle();
      if (!active) return;
      if (error) {
        console.warn('Seller identity status could not be loaded:', error.message);
        return;
      }
      setSellerIdentityVerification(data || null);
      if (data) {
        setSellerLegalName(data.legal_name || '');
        setSellerIdentityDocumentType(data.document_type || 'national_id');
      }
    };
    void loadIdentity();
    return () => { active = false; };
  }, [session?.user?.id]);
  const [paymentLoading, setPaymentLoading] = useState(false);
  const [paymentError, setPaymentError] = useState('');
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [checkoutMessage, setCheckoutMessage] = useState('');
  const [checkoutMessageType, setCheckoutMessageType] = useState<'success' | 'error' | 'info'>('info');
  const [paymentConfirmationOrderId, setPaymentConfirmationOrderId] = useState<string | null>(null);
  const [checkoutMethod, setCheckoutMethod] = useState<'cyzora'>('cyzora');
  const [subscriptionPhone, setSubscriptionPhone] = useState('');

  const [productName, setProductName] = useState('');
  const [productDescription, setProductDescription] = useState('');
  const [productPrice, setProductPrice] = useState('');
  const [productOriginalPrice, setProductOriginalPrice] = useState('');
  const [productStock, setProductStock] = useState('10');
  const [productImages, setProductImages] = useState<string[]>([]);
  const [productImageMimeTypes, setProductImageMimeTypes] = useState<string[]>([]);
  const [productImageBase64s, setProductImageBase64s] = useState<string[]>([]);
  const [productImageUploading, setProductImageUploading] = useState(false);
  const productImagePickerLock = useRef(false);
  const [productImagePicking, setProductImagePicking] = useState(false);
  const [productCategory, setProductCategory] = useState('Fashion & Clothing');
  const [productCategoryIsShoes, setProductCategoryIsShoes] = useState(false);
  const [productSizeOptions, setProductSizeOptions] = useState<string[]>([]);
  const [productVariantColors, setProductVariantColors] = useState<string[]>([]);
  const [productVariantModels, setProductVariantModels] = useState<string[]>([]);
  const [productVariantDetails, setProductVariantDetails] = useState<Record<string, { price: string; stock: string; image_url: string }>>({});
  const [productVariantColorImages, setProductVariantColorImages] = useState<Record<string, string>>({});
  const [expandedVariantPriceOptions, setExpandedVariantPriceOptions] = useState<Record<string, boolean>>({});
  const [selectedProductVariantId, setSelectedProductVariantId] = useState('');
  const [addingProduct, setAddingProduct] = useState(false);
  const [productSaveError, setProductSaveError] = useState('');
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [sellerProducts, setSellerProducts] = useState<Product[]>([]);
  const [sellerProductsLoading, setSellerProductsLoading] = useState(false);
  const [sellerWallet, setSellerWallet] = useState<any | null>(null);
  const [sellerWalletTransactions, setSellerWalletTransactions] = useState<any[]>([]);
  const [walletLoading, setWalletLoading] = useState(false);
  const [payoutRequests, setPayoutRequests] = useState<any[]>([]);
  const [payoutAmount, setPayoutAmount] = useState('');
  const payoutMethod = 'mpesa' as const;
  const [payoutAccount, setPayoutAccount] = useState('');
  const [payoutSubmitting, setPayoutSubmitting] = useState(false);
  const [adminPayoutRequests, setAdminPayoutRequests] = useState<any[]>([]);
  const [sellerPayoutChannels, setSellerPayoutChannels] = useState<any[]>([]);
  const [payoutChannelInputs, setPayoutChannelInputs] = useState<Record<string, string>>({});
  const [payoutPhoneRequest, setPayoutPhoneRequest] = useState<any | null>(null);
  const [adminPayoutPhoneRequests, setAdminPayoutPhoneRequests] = useState<any[]>([]);
  const [adminDeletionRequests, setAdminDeletionRequests] = useState<any[]>([]);
  const [adminAdvertisements, setAdminAdvertisements] = useState<any[]>([]);
  const [adminAdProducts, setAdminAdProducts] = useState<any[]>([]);
  const [activeAdvertisements, setActiveAdvertisements] = useState<any[]>([]);
  const [activeAdvertisementIndex, setActiveAdvertisementIndex] = useState(0);
  const [heroSlideIndex, setHeroSlideIndex] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setHeroSlideIndex(index => (index + 1) % 3), 4800);
    return () => clearInterval(timer);
  }, []);
  const [selectedAdProductId, setSelectedAdProductId] = useState('');
  const [selectedAdDuration, setSelectedAdDuration] = useState(7);
  const [adSaving, setAdSaving] = useState(false);
  const [sellerAdProductId, setSellerAdProductId] = useState('');
  const [sellerAdDuration, setSellerAdDuration] = useState(7);
  const [sellerAdPhone, setSellerAdPhone] = useState('');
  const [sellerAdPaying, setSellerAdPaying] = useState(false);
  const [sellerAdPayments, setSellerAdPayments] = useState<any[]>([]);
  const [sellerAdPaymentsLoading, setSellerAdPaymentsLoading] = useState(false);
  const [adminAdPaymentRequests, setAdminAdPaymentRequests] = useState<any[]>([]);

  const [categoryRows, setCategoryRows] = useState<Category[]>([]);
  const isShoesCategoryRow = (category: Category) => {
    let current: Category | undefined = category;
    const visited = new Set<string>();
    while (current && !visited.has(current.id)) {
      visited.add(current.id);
      if (current.id === SHOES_CATEGORY_ID || isShoesCategoryName(current.name)) return true;
      current = current.parent_id
        ? categoryRows.find(row => row.id === current?.parent_id)
        : undefined;
    }
    return isShoesCategoryName(category.name);
  };
  const isShoesProductCategory = (name: string) => {
    const normalizedName = String(name || '').trim().toLocaleLowerCase();
    if (normalizedName === 'shoes & bags' || normalizedName === 'shoes and bags') return true;
    const selected = categoryRows.find(row => row.name.trim().toLocaleLowerCase() === normalizedName);
    return (selected ? isShoesCategoryRow(selected) : false) || isShoesCategoryName(name);
  };
  const isClothingProductCategory = (name: string) => {
    const normalizedName = String(name || '').trim().toLocaleLowerCase();
    let current = categoryRows.find(row => row.name.trim().toLocaleLowerCase() === normalizedName);
    const visited = new Set<string>();
    while (current && !visited.has(current.id)) {
      visited.add(current.id);
      if (current.name.trim().toLocaleLowerCase() === 'fashion & clothing') return true;
      current = current.parent_id ? categoryRows.find(row => row.id === current?.parent_id) : undefined;
    }
    return normalizedName === 'fashion & clothing';
  };
  const getProductCategoryDescendants = (parentId: string, visited = new Set<string>()): Category[] => {
    if (visited.has(parentId)) return [];
    visited.add(parentId);
    return categoryRows.filter(row => row.parent_id === parentId).flatMap(row => [row, ...getProductCategoryDescendants(row.id, visited)]);
  };

  // Keep each signed-in customer's cart and favorites on this device.
  // User-scoped keys prevent data from one account appearing in another account.
  useEffect(() => {
    let active = true;
    const userId = session?.user?.id;

    if (!userId) {
      setCart([]);
      setFavoriteIds([]);
      setLocalDataReadyForUser(null);
      return () => { active = false; };
    }

    setLocalDataReadyForUser(null);
    setCart([]);
    setFavoriteIds([]);
    AsyncStorage.multiGet([`imsiya:cart:${userId}`, `imsiya:favorites:${userId}`])
      .then(([cartEntry, favoritesEntry]) => {
        if (!active) return;
        try {
          const savedCart = cartEntry?.[1] ? JSON.parse(cartEntry[1]) : [];
          setCart(Array.isArray(savedCart) ? savedCart.map((item: any) => ({ ...item, cartLineId: item.cartLineId || `${item.id}:base` })) : []);
        } catch {
          setCart([]);
        }
        try {
          const savedFavorites = favoritesEntry?.[1] ? JSON.parse(favoritesEntry[1]) : [];
          setFavoriteIds(Array.isArray(savedFavorites) ? savedFavorites.filter((id: unknown) => typeof id === 'string') : []);
        } catch {
          setFavoriteIds([]);
        }
        setLocalDataReadyForUser(userId);
      })
      .catch(error => {
        console.log('Local cart/favorites restore failed:', error?.message || error);
        if (active) setLocalDataReadyForUser(userId);
      });

    return () => { active = false; };
  }, [session?.user?.id]);

  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId || localDataReadyForUser !== userId) return;
    AsyncStorage.multiSet([
      [`imsiya:cart:${userId}`, JSON.stringify(cart)],
      [`imsiya:favorites:${userId}`, JSON.stringify(favoriteIds)],
    ] as [string, string][]).catch(error => console.log('Local cart/favorites save failed:', error?.message || error));
  }, [cart, favoriteIds, session?.user?.id, localDataReadyForUser]);

  // Load the signed-in user's own shop so seller-only wallet navigation is hidden from customers.
  useEffect(() => {
    let active = true;
    const userId = session?.user?.id;
    if (!userId) {
      setMyShop(null);
      return () => { active = false; };
    }
    const loadOwnedShopForAccess = async () => {
      const { data, error } = await supabase
        .from('shops')
        .select('id, shop_name, description, phone, active')
        .eq('owner_id', userId)
        .maybeSingle();
      if (!active) return;
      if (error) {
        console.log('Seller access check failed:', error.message);
        setMyShop(null);
        return;
      }
      setMyShop(data as Shop | null);
    };
    void loadOwnedShopForAccess();
    return () => { active = false; };
  }, [session?.user?.id]);

  // Load the administrator role from the protected public profile row.
  // The previous APK never populated profileRole, so the Admin Dashboard stayed hidden.
  useEffect(() => {
    let active = true;

    const loadProfileRole = async () => {
      const userId = session?.user?.id;
      if (!userId) {
        setProfileRole('');
        return;
      }

      try {
        const { data, error } = await supabase
          .from('profiles')
          .select('role, full_name, phone, delivery_county, delivery_town, delivery_address, delivery_notes')
          .eq('id', userId)
          .maybeSingle();

        if (!active) return;
        if (error) throw error;

        setDeliveryName(String(data?.full_name || session?.user?.user_metadata?.full_name || ''));
        setDeliveryPhone(String(data?.phone || ''));
        setDeliveryCounty(String(data?.delivery_county || ''));
        setDeliveryTown(String(data?.delivery_town || ''));
        setDeliveryAddress(String(data?.delivery_address || ''));
        setDeliveryNotes(String(data?.delivery_notes || ''));

        const profileRoleValue = String(data?.role || '').trim().toLowerCase();
        const trustedAppRole = String(session?.user?.app_metadata?.role || '').trim().toLowerCase();
        const role = ['admin', 'super_admin'].includes(profileRoleValue)
          ? profileRoleValue
          : trustedAppRole;
        setProfileRole(['admin', 'super_admin'].includes(role) ? role : '');
      } catch (error: any) {
        console.log('Profile role could not be loaded:', error?.message || error);
        const trustedAppRole = String(session?.user?.app_metadata?.role || '').trim().toLowerCase();
        if (active) setProfileRole(['admin', 'super_admin'].includes(trustedAppRole) ? trustedAppRole : '');
      }
    };

    loadProfileRole();
    return () => {
      active = false;
    };
  }, [session?.user?.id]);

  const loadCategories = async () => {
    const { data, error } = await supabase
      .from('categories')
      .select('id, name, parent_id')
      .order('name', { ascending: true });

    if (error) {
      console.log('Category error:', error.message);
      return;
    }

    const loadedCategories = (data || []) as Category[];
    setCategoryRows(loadedCategories);
    setProductCategory(current =>
      loadedCategories.some(item => item.name.toLowerCase() === current.toLowerCase())
        ? current
        : loadedCategories.find(item => item.name === 'Fashion & Clothing')?.name || loadedCategories[0]?.name || ''
    );
  };

  const loadProducts = async (reset = true, categoryFilter = category, discoveryCountry = selectedDiscoveryCountry, discoveryCounty = selectedDiscoveryCounty) => {
    const pageSize = 40;
    if (reset) {
      setProductsLoading(true);
      setProductsLoadingMore(false);
      setProductError('');
    } else {
      if (productsLoading || productsLoadingMore || !productsHasMore) return;
      setProductsLoadingMore(true);
    }

    try {
      const page = reset ? 0 : productsPage;
      const from = page * pageSize;
      let countrySellerIds: string[] | null = null;
      if (discoveryCountry !== 'All countries') {
        const { data: countryShops, error: countryError } = await supabase
          .from('shops')
          .select('owner_id, country, county')
          .eq('active', true);
        if (countryError) throw countryError;
        // Include active Kenya shops with legacy/missing country data in the
        // All counties view, so existing products are not silently hidden.
        // When a specific county is selected, require an exact Kenya county.
        const matchingCountryShops = (countryShops || []).filter((shop: any) => {
          const shopCountry = String(shop.country || '').trim().toLocaleLowerCase();
          const shopCounty = String(shop.county || '').trim().toLocaleLowerCase();
          const requestedCountry = String(discoveryCountry || '').trim().toLocaleLowerCase();
          const requestedCounty = String(discoveryCounty || '').trim().toLocaleLowerCase();
          if (requestedCountry === 'kenya' && requestedCounty) {
            return shopCountry === 'kenya' && shopCounty === requestedCounty;
          }
          if (requestedCountry === 'kenya') {
            return shopCountry === 'kenya' || !shopCountry;
          }
          return shopCountry === requestedCountry;
        });
        countrySellerIds = matchingCountryShops.map((shop: any) => String(shop.owner_id)).filter(Boolean);
      }
      let query = supabase
        .from('products')
        .select('id, seller_id, name, price, original_price, image_url, image_urls, stock, description, size_options, product_variants, categories(name)')
        .eq('active', true)
        .order('created_at', { ascending: false })
        .range(from, from + pageSize - 1);
      if (countrySellerIds !== null) {
        if (countrySellerIds.length === 0) {
          setProducts([]);
          setProductsHasMore(false);
          setProductsPage(0);
          return;
        }
        query = query.in('seller_id', countrySellerIds);
      }
      if (categoryFilter !== 'Dhammaan') {
        const exactCategory = categoryRows.find(row =>
          row.name.trim().toLocaleLowerCase() === categoryFilter.trim().toLocaleLowerCase()
        );
        if (!exactCategory) throw new Error(tr('Qaybtan lama helin.', 'This category could not be found.'));
        query = query.eq('category_id', exactCategory.id);
      }
      const { data, error } = await query;
      if (error) throw error;

      const sellerIds = [...new Set((data || []).map((item: any) => item.seller_id).filter(Boolean))];
      const shopNames = new Map<string, { name: string; county: string; country: string }>();
      if (sellerIds.length) {
        const { data: shops, error: shopsError } = await supabase
          .from('shops')
          .select('owner_id, shop_name, country, county')
          .in('owner_id', sellerIds)
          .eq('active', true);
        if (shopsError) console.warn('Could not load product shop names:', shopsError.message);
        (shops || []).forEach((shop: any) => {
          if (shop.owner_id && shop.shop_name) shopNames.set(shop.owner_id, { name: shop.shop_name, county: String(shop.county || ''), country: String(shop.country || '') });
        });
      }

      const formatted: Product[] = (data || []).map((item: any) => ({
        id: item.id,
        seller_id: item.seller_id,
        shop_name: item.seller_id ? shopNames.get(item.seller_id)?.name || '' : '',
        shop_county: item.seller_id ? shopNames.get(item.seller_id)?.county || '' : '',
        shop_country: item.seller_id ? shopNames.get(item.seller_id)?.country || '' : '',
        name: item.name,
        price: Number(item.price || 0),
        original_price: item.original_price == null ? null : Number(item.original_price),
        image_url: item.image_url,
        image_urls: Array.isArray(item.image_urls) && item.image_urls.length ? item.image_urls : (item.image_url ? [item.image_url] : []),
        stock: Number(item.stock || 0),
        description: item.description || '',
        size_options: Array.isArray(item.size_options) ? item.size_options : [],
        product_variants: Array.isArray(item.product_variants) ? item.product_variants : [],
        category: Array.isArray(item.categories)
          ? item.categories[0]?.name || 'Other Products'
          : item.categories?.name || 'Other Products',
      }));

      setProducts(current => reset ? formatted : [...current, ...formatted]);
      setProductsPage(page + 1);
      setProductsHasMore(formatted.length === pageSize);
    } catch (e: any) {
      setProductError(e.message || tr('Alaabta lama soo qaadi karin.', 'Could not load products.'));
    } finally {
      if (reset) setProductsLoading(false);
      else setProductsLoadingMore(false);
    }
  };

  // Load the first page as soon as the app starts. Previously products were only
  // fetched from the search/filter control, so Home looked empty until Load more
  // was pressed (which accidentally fetched page zero).
  useEffect(() => {
    void loadCategories();
    void loadProducts(true);
  }, []);

  const loadAdvertisements = async () => {
    const { data, error } = await supabase
      .from('advertisements')
      .select('id, product_id, seller_id, starts_at, ends_at, duration_days, amount_usd, active, products(id, seller_id, name, price, original_price, image_url, image_urls, stock, description, categories(name))')
      .eq('active', true)
      .lte('starts_at', new Date().toISOString())
      .gt('ends_at', new Date().toISOString())
      .order('created_at', { ascending: true });
    if (error) {
      console.log('Advertisement load failed:', error.message);
      return;
    }
    const formatted = (data || []).map((ad: any) => {
      const item = Array.isArray(ad.products) ? ad.products[0] : ad.products;
      if (!item) return null;
      return {
        ...ad,
        product: {
          id: item.id,
          seller_id: item.seller_id,
          name: item.name,
          price: Number(item.price || 0),
          original_price: item.original_price == null ? null : Number(item.original_price),
          image_url: item.image_url,
          image_urls: Array.isArray(item.image_urls) && item.image_urls.length ? item.image_urls : (item.image_url ? [item.image_url] : []),
          stock: Number(item.stock || 0),
          description: item.description || '',
          category: Array.isArray(item.categories) ? item.categories[0]?.name || 'Other Products' : item.categories?.name || 'Other Products',
        },
      };
    }).filter(Boolean);
    setActiveAdvertisements(formatted);
  };

  useEffect(() => {
    void loadAdvertisements();
    const refresh = setInterval(() => { void loadAdvertisements(); }, 30000);
    return () => clearInterval(refresh);
  }, []);

  useEffect(() => {
    if (activeAdvertisements.length < 2) {
      setActiveAdvertisementIndex(0);
      return;
    }
    const rotate = setInterval(() => {
      setActiveAdvertisementIndex(current => (current + 1) % activeAdvertisements.length);
    }, 4800);
    return () => clearInterval(rotate);
  }, [activeAdvertisements.length]);

  const loadAdminData = async () => {
    if (!isAdmin) return;
    setAdminLoading(true);
    try {
      // Load each dashboard section independently. A missing/denied table must
      // not hide valid seller applications or the rest of the admin dashboard.
      const [sellersResult, ordersResult, subscriptionsResult, walletResult, payoutsResult, payoutChannelsResult, payoutPhoneRequestsResult, deletionRequestsResult, revenueResult, adsResult, adProductsResult, adPaymentsResult] = await Promise.all([
        // Include approved applications too, so an application does not disappear
        // from the dashboard immediately after approval.
        supabase.from('seller_profiles').select('id, shop_name, description, approved, created_at').order('created_at', { ascending: false }).limit(100),
        supabase.from('orders').select('id, customer_id, total_amount, currency, usd_total_amount, status, payment_status, payment_method, delivery_full_name, delivery_phone, delivery_county, delivery_town, delivery_address, delivery_notes, created_at').order('created_at', { ascending: false }).limit(50),
        supabase.from('shop_subscriptions').select('id, shop_id, amount, currency, status, started_at, expires_at, created_at').order('created_at', { ascending: false }).limit(50),
        supabase.from('wallet_transactions').select('id, seller_id, amount, transaction_type, description, order_id, created_at').order('created_at', { ascending: false }).limit(50),
        supabase.from('payout_requests').select('id, seller_id, amount, status, payout_method, payout_account, created_at, processed_at, admin_note').order('created_at', { ascending: false }).limit(100),
        supabase.from('seller_payout_channels').select('seller_id, phone, cyzora_channel_id, status, verified_at'),
        supabase.from('seller_payout_phone_requests').select('seller_id, phone, status, admin_note, submitted_at').order('submitted_at', { ascending: false }).limit(100),
        supabase.from('account_deletion_requests').select('id, requester_id, requester_email, status, requested_at, processed_at, admin_note').order('requested_at', { ascending: false }).limit(100),
        supabase.functions.invoke('admin-subscription-revenue'),
        supabase.from('advertisements').select('id, product_id, seller_id, starts_at, ends_at, duration_days, amount_usd, active').eq('active', true).order('created_at', { ascending: false }),
        supabase.from('products').select('id, seller_id, name, price, image_url, active').eq('active', true).order('created_at', { ascending: false }).limit(200),
        supabase.from('advertisement_payments').select('id, seller_id, product_id, duration_days, amount_usd, amount_kes, status, phone, mpesa_receipt, paid_at, created_at').in('status', ['paid','pending']).order('created_at', { ascending: false }).limit(100),
      ]);

      const errors: string[] = [];
      const applyResult = (label: string, result: any, setter: (value: any[]) => void) => {
        if (result.error) {
          errors.push(label + ': ' + result.error.message);
          return;
        }
        setter(result.data || []);
      };

      applyResult('Seller applications', sellersResult, setPendingSellers);
      const verificationResult = await supabase
        .from('seller_identity_verifications')
        .select('user_id, legal_name, document_type, document_path, document_back_path, verification_status, submitted_at, reviewed_at, rejection_reason')
        .order('submitted_at', { ascending: false })
        .limit(100);
      if (verificationResult.error) errors.push('Seller identity verification: ' + verificationResult.error.message);
      else setPendingSellerVerifications(verificationResult.data || []);
      applyResult('Customer orders', ordersResult, setAdminOrders);
      applyResult('Shop subscriptions', subscriptionsResult, setAdminSubscriptions);
      applyResult('Seller wallet', walletResult, setAdminWallet);
      applyResult('Payout requests', payoutsResult, setAdminPayoutRequests);
      if (payoutChannelsResult.error) errors.push('Seller payout channels: ' + payoutChannelsResult.error.message);
      else {
        const channels = payoutChannelsResult.data || [];
        setSellerPayoutChannels(channels);
        setPayoutChannelInputs(Object.fromEntries(channels.map((channel: any) => [channel.seller_id, channel.cyzora_channel_id])));
      }
      applyResult('Seller payout phone requests', payoutPhoneRequestsResult, setAdminPayoutPhoneRequests);
      applyResult('Account deletion requests', deletionRequestsResult, setAdminDeletionRequests);
      if (adsResult.error) errors.push('Advertisements: ' + adsResult.error.message);
      else setAdminAdvertisements(adsResult.data || []);
      if (adProductsResult.error) errors.push('Advertisement products: ' + adProductsResult.error.message);
      else setAdminAdProducts(adProductsResult.data || []);
      if (adPaymentsResult.error) errors.push('Advertisement payment requests: ' + adPaymentsResult.error.message);
      else setAdminAdPaymentRequests(adPaymentsResult.data || []);
      if (revenueResult.error) {
        setAdminRevenueError(revenueResult.error.message || 'Could not load subscription revenue.');
      } else {
        setAdminSubscriptionRevenue(revenueResult.data || null);
        setAdminRevenueError(revenueResult.data?.error || '');
      }

      if (errors.length) {
        console.log('Some IMSIYA admin dashboard sections could not load:', errors);
        Alert.alert(
          'IMSIYA Admin',
          tr('Qaybo ka mid ah dashboard-ka lama soo rari karin: ', 'Some dashboard sections could not load: ') + errors.join(' · ')
        );
      }
    } catch (e: any) {
      console.log('Admin dashboard load failed:', e?.message || e);
      Alert.alert('IMSIYA Admin', e.message || tr('Dashboard-ka maamulka lama soo rari karin.', 'Could not load the admin dashboard.'));
    } finally {
      setAdminLoading(false);
    }
  };

  const loadSellerAdvertisementPayments = async () => {
    if (!session?.user?.id) return;
    setSellerAdPaymentsLoading(true);
    try {
      const { data, error } = await supabase.from('advertisement_payments').select('id, product_id, duration_days, amount_usd, amount_kes, status, mpesa_receipt, created_at').eq('seller_id', session.user.id).order('created_at', { ascending: false }).limit(20);
      if (error) throw error;
      setSellerAdPayments(data || []);
    } catch (error: any) { Alert.alert('IMSIYA', error.message || tr('Xaaladda lacagta xayeysiiska lama soo qaadi karin.', 'Could not load advertisement payment status.')); }
    finally { setSellerAdPaymentsLoading(false); }
  };
  const startSellerAdvertisementPayment = async () => {
    if (!session?.user?.id) { Alert.alert('IMSIYA', tr('Marka hore gal akoonka.', 'Please sign in first.')); return; }
    if (!sellerAdProductId) { Alert.alert('IMSIYA', tr('Dooro badeecadda aad xayeysiinayso.', 'Choose the product you want to advertise.')); return; }
    if (sellerAdPhone.replace(/[^0-9]/g, '').length < 9) { Alert.alert('IMSIYA', tr('Geli lambarka M-Pesa sax ah.', 'Enter a valid M-Pesa phone number.')); return; }
    setSellerAdPaying(true);
    try {
      const { data, error } = await supabase.functions.invoke('create-cyzora-advertisement-payment', { body: { product_id: sellerAdProductId, duration_days: sellerAdDuration, phone: sellerAdPhone.trim() } });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      if (!data?.success || !data?.payment_id) throw new Error(tr('Lacag-bixinta xayeysiiska lama bilaabin.', 'Advertisement payment did not start.'));
      Alert.alert('IMSIYA', tr('Codsiga M-Pesa waa la diray. Ka eeg telefoonkaaga oo geli PIN-ka. Xayeysiiska lama daabacayo ilaa Cyzora xaqiijiso lacagta, maamulka IMSIYA-na ansixiyo.', 'M-Pesa prompt sent. Check your phone and enter your PIN. Your ad will not be published until Cyzora verifies payment and IMSIYA admin approves it.') + '\nKES ' + Number(data.amount_kes).toLocaleString('en-KE') + ' · $' + Number(data.amount_usd).toFixed(2));
      setSellerAdProductId('');
      await loadSellerAdvertisementPayments();
    } catch (error: any) {
      let message = error?.message || tr('Lacag-bixinta xayeysiiska lama bilaabi karin.', 'Could not start advertisement payment.');
      if (error?.context?.status) { try { const response = typeof error.context.clone === 'function' ? error.context.clone() : error.context; const payload = await response.json(); if (payload?.error) message = payload.error; } catch {} }
      setCheckoutMessageType('error');
      setCheckoutMessage(message);
    } finally { setSellerAdPaying(false); }
  };
  const publishPaidAdvertisement = async (payment: any) => {
    if (!isAdmin || payment?.status !== 'paid') return;
    const product = adminAdProducts.find(item => item.id === payment.product_id);
    if (!product) { Alert.alert('IMSIYA', tr('Badeecadda codsigan lama helin.', 'The product for this request could not be found.')); return; }
    if (adminAdvertisements.filter(ad => new Date(ad.ends_at) > new Date()).length >= 5) { Alert.alert('IMSIYA', tr('Shanta boos way buuxaan. Sug boos bannaan.', 'All five ad slots are occupied. Wait for a slot to open.')); return; }
    if (adminAdvertisements.some(ad => ad.seller_id === payment.seller_id && new Date(ad.ends_at) > new Date())) { Alert.alert('IMSIYA', tr('Dukaankan hore ayuu xayeysiis firfircoon u leeyahay.', 'This shop already has an active ad.')); return; }
    setAdSaving(true);
    try {
      const now = new Date();
      const { error } = await supabase.from('advertisements').insert({ product_id: payment.product_id, seller_id: payment.seller_id, starts_at: now.toISOString(), ends_at: new Date(now.getTime() + Number(payment.duration_days) * 86400000).toISOString(), duration_days: payment.duration_days, amount_usd: payment.amount_usd, active: true, created_by: session?.user?.id, payment_request_id: payment.id });
      if (error) throw error;
      const { error: updateError } = await supabase.from('advertisement_payments').update({ status: 'published' }).eq('id', payment.id).eq('status', 'paid');
      if (updateError) throw updateError;
      await Promise.all([loadAdminData(), loadAdvertisements()]);
      Alert.alert('IMSIYA', tr('Lacagta waa la xaqiijiyey, xayeysiiskana waa la daabacay.', 'Payment verified and advertisement published.'));
    } catch (error: any) { Alert.alert('IMSIYA', error.message || tr('Xayeysiiska lama daabici karin.', 'Could not publish the advertisement.')); }
    finally { setAdSaving(false); }
  };

  const createAdvertisement = async () => {
    if (!isAdmin || !session?.user?.id) return;
    const product = adminAdProducts.find(item => item.id === selectedAdProductId);
    if (!product) {
      Alert.alert('IMSIYA', tr('Dooro badeecadda la xayeysiinayo.', 'Choose a product to advertise.'));
      return;
    }
    const priceByDuration: Record<number, number> = { 3: 2, 7: 5, 14: 8, 30: 15 };
    const amount = priceByDuration[selectedAdDuration];
    setAdSaving(true);
    try {
      const now = new Date();
      const endsAt = new Date(now.getTime() + selectedAdDuration * 24 * 60 * 60 * 1000);
      const { error } = await supabase.from('advertisements').insert({
        product_id: product.id,
        seller_id: product.seller_id,
        starts_at: now.toISOString(),
        ends_at: endsAt.toISOString(),
        duration_days: selectedAdDuration,
        amount_usd: amount,
        active: true,
        created_by: session.user.id,
      });
      if (error) throw error;
      setSelectedAdProductId('');
      await Promise.all([loadAdminData(), loadAdvertisements()]);
      Alert.alert('IMSIYA', tr('Xayeysiiska waa la geliyey.', 'Advertisement is now live.'));
    } catch (error: any) {
      const message = String(error?.message || 'Could not create advertisement.');
      Alert.alert('IMSIYA', message.includes('five advertisement slots')
        ? tr('Shanta boos way buuxaan. Sug ilaa boos bannaan uu furmo.', 'All five ad slots are occupied. Wait for a slot to become available.')
        : message.includes('advertisements_one_active_per_seller')
          ? tr('Dukaankan hore ayuu xayeysiis firfircoon u leeyahay.', 'This shop already has an active advertisement.')
          : message);
    } finally {
      setAdSaving(false);
    }
  };

  const deactivateAdvertisement = async (id: string) => {
    if (!isAdmin) return;
    const { error } = await supabase.from('advertisements').update({ active: false }).eq('id', id);
    if (error) {
      Alert.alert('IMSIYA', error.message);
      return;
    }
    await Promise.all([loadAdminData(), loadAdvertisements()]);
  };

  const saveSellerPayoutChannel = async (request: any) => {
    if (!isAdmin || !session?.user?.id) return;
    const channelId = String(payoutChannelInputs[request.seller_id] || '').trim();
    if (!channelId) {
      Alert.alert('IMSIYA Admin', tr('Geli Cyzora channel ID-ga la xaqiijiyey.', 'Enter the verified Cyzora channel ID.'));
      return;
    }
    try {
      const phone = String(request.phone || request.payout_account || '').replace(/[^0-9]/g, '');
      let normalizedPhone = phone;
      if (normalizedPhone.startsWith('0')) normalizedPhone = '254' + normalizedPhone.slice(1);
      if (normalizedPhone.startsWith('7') || normalizedPhone.startsWith('1')) normalizedPhone = '254' + normalizedPhone;
      if (!/^254[17][0-9]{8}$/.test(normalizedPhone)) throw new Error('Seller M-Pesa number is invalid.');
      const { error } = await supabase.from('seller_payout_channels').upsert({
        seller_id: request.seller_id,
        phone: normalizedPhone,
        cyzora_channel_id: channelId,
        status: 'verified',
        verified_by: session.user.id,
        verified_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }, { onConflict: 'seller_id' });
      if (error) throw error;
      const { error: reviewError } = await supabase.from('seller_payout_phone_requests').update({
        status: 'verified',
        reviewed_by: session.user.id,
        reviewed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }).eq('seller_id', request.seller_id);
      if (reviewError) throw reviewError;
      Alert.alert('IMSIYA Admin', tr('Cyzora channel-ka iibiyaha waa la kaydiyey.', 'Seller Cyzora payout channel saved.'));
      await loadAdminData();
    } catch (e: any) {
      Alert.alert('IMSIYA Admin', e.message || tr('Channel-ka lama kaydin karin.', 'Could not save payout channel.'));
    }
  };

  const openSellerIdentityDocument = async (path: string) => {
    if (!isAdmin || !path) return;
    try {
      const { data, error } = await supabase.storage
        .from('seller-identity-documents')
        .createSignedUrl(path, 300);
      if (error) throw error;
      if (!data?.signedUrl) throw new Error('Could not create a secure document link.');
      await Linking.openURL(data.signedUrl);
    } catch (e: any) {
      Alert.alert('IMSIYA Admin', e.message || tr('Dukumentiga lama furi karin.', 'Could not open the identity document.'));
    }
  };

  const reviewSellerIdentity = async (sellerId: string, nextStatus: 'approved' | 'rejected') => {
    if (!isAdmin || !session?.user?.id) return;
    try {
      const { error } = await supabase
        .from('seller_identity_verifications')
        .update({
          verification_status: nextStatus,
          reviewed_by: session.user.id,
          reviewed_at: new Date().toISOString(),
          rejection_reason: nextStatus === 'rejected' ? 'Please upload a clear, valid ID or Passport image.' : null,
        })
        .eq('user_id', sellerId);
      if (error) throw error;
      Alert.alert('IMSIYA Admin', nextStatus === 'approved'
        ? tr('Aqoonsiga iibiyaha waa la xaqiijiyey.', 'Seller identity has been verified.')
        : tr('Dukumentiga waa la diiday. Iibiyuhu ha soo geliyo sawir cad.', 'Document rejected. The seller must upload a clear image.'));
      await loadAdminData();
    } catch (e: any) {
      Alert.alert('IMSIYA Admin', e.message || tr('Xaqiijinta aqoonsiga way fashilantay.', 'Identity review failed.'));
    }
  };

  const pickSellerIdentityDocument = async (side: 'front' | 'back') => {
    try {
      if (Platform.OS !== 'web') {
        const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted) {
          Alert.alert('IMSIYA', tr('Fadlan oggolow in IMSIYA ay sawirrada ka doorato telefoonkaaga.', 'Please allow IMSIYA to access your photos.'));
          return;
        }
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        quality: 0.82,
        allowsMultipleSelection: false,
      });
      const asset = !result.canceled ? result.assets?.[0] : undefined;
      if (!asset?.uri) return;
      const mimeType = asset.mimeType || 'image/jpeg';
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(mimeType)) {
        Alert.alert('IMSIYA', tr('Isticmaal JPG, PNG ama WEBP.', 'Use a JPG, PNG or WEBP image.'));
        return;
      }
      if (asset.fileSize && asset.fileSize > 5 * 1024 * 1024) {
        Alert.alert('IMSIYA', tr('Sawirku waa inuu ka yaraadaa 5MB.', 'The image must be smaller than 5MB.'));
        return;
      }
      const selected = { uri: asset.uri, mimeType, fileSize: asset.fileSize };
      if (side === 'front') setSellerIdentityFront(selected);
      else setSellerIdentityBack(selected);
    } catch (e: any) {
      Alert.alert('IMSIYA', e.message || tr('Sawirka aqoonsiga lama dooran karin.', 'Could not select the identity image.'));
    }
  };

  const submitSellerIdentityVerification = async () => {
    const userId = session?.user?.id;
    if (!userId) {
      Alert.alert('IMSIYA', tr('Marka hore akoonka gal.', 'Please sign in first.'));
      return;
    }
    if (sellerLegalName.trim().length < 2 || !sellerIdentityFront) {
      Alert.alert('IMSIYA', tr('Geli magacaaga sharci ah oo dooro sawirka aqoonsiga.', 'Enter your legal name and select your identity document image.'));
      return;
    }
    if (sellerIdentityDocumentType === 'national_id' && !sellerIdentityBack) {
      Alert.alert('IMSIYA', tr('Ka dooro labada dhinac ee National ID-ga.', 'Please select both the front and back of your National ID.'));
      return;
    }
    setSellerIdentityUploading(true);
    const bucket = supabase.storage.from('seller-identity-documents');
    const uploadedPaths: string[] = [];
    try {
      const uploadImage = async (image: {uri:string;mimeType:string}, side: string) => {
        const response = await fetch(image.uri);
        if (!response.ok) throw new Error(tr('Sawirka aqoonsiga lama akhrin karin.', 'Could not read the identity image.'));
        const buffer = await response.arrayBuffer();
        if (!buffer.byteLength || buffer.byteLength > 5 * 1024 * 1024) {
          throw new Error(tr('Sawir kasta waa inuu ka yaraadaa 5MB.', 'Each identity image must be 5MB or smaller.'));
        }
        const ext = image.mimeType === 'image/png' ? 'png' : image.mimeType === 'image/webp' ? 'webp' : 'jpg';
        const path = userId + '/identity-' + Date.now() + '-' + side + '-' + Math.random().toString(36).slice(2, 8) + '.' + ext;
        const { error } = await bucket.upload(path, buffer, { contentType: image.mimeType, upsert: false });
        if (error) throw error;
        uploadedPaths.push(path);
        return path;
      };
      const frontPath = await uploadImage(sellerIdentityFront, 'front');
      const backPath = sellerIdentityDocumentType === 'national_id' && sellerIdentityBack
        ? await uploadImage(sellerIdentityBack, 'back')
        : null;
      const { error } = await supabase.from('seller_identity_verifications').upsert({
        user_id: userId,
        legal_name: sellerLegalName.trim(),
        document_type: sellerIdentityDocumentType,
        document_path: frontPath,
        document_back_path: backPath,
      }, { onConflict: 'user_id' });
      if (error) throw error;
      const previousPaths = [sellerIdentityVerification?.document_path, sellerIdentityVerification?.document_back_path].filter(Boolean);
      if (previousPaths.length) {
        const { error: removeError } = await bucket.remove(previousPaths);
        if (removeError) console.warn('Previous identity document cleanup failed:', removeError.message);
      }
      const { data } = await supabase.from('seller_identity_verifications')
        .select('user_id, legal_name, document_type, document_path, document_back_path, verification_status, submitted_at, rejection_reason')
        .eq('user_id', userId).single();
      setSellerIdentityVerification(data || null);
      setSellerIdentityFront(null);
      setSellerIdentityBack(null);
      Alert.alert('IMSIYA', tr('Aqoonsiga waa la gudbiyey. Maamulka IMSIYA ayaa dib u eegi doona.', 'Identity submitted. IMSIYA administrators will review it.'));
    } catch (e: any) {
      if (uploadedPaths.length) await bucket.remove(uploadedPaths);
      Alert.alert('IMSIYA', e.message || tr('Aqoonsiga lama gudbin karin.', 'Could not submit identity verification.'));
    } finally {
      setSellerIdentityUploading(false);
    }
  };

  const approveSeller = async (sellerId: string) => {
    if (!isAdmin) return;
    try {
      // Identity verification is a prerequisite; the protected RPC enforces it again.
      const { data: shopActivated, error } = await supabase.rpc('admin_approve_seller', {
        p_seller_id: sellerId,
      });
      if (error) throw error;
      Alert.alert('IMSIYA Admin', shopActivated
        ? tr('Iibiyaha waa la ansixiyey, lacagtiisana waa la xaqiijiyey. Dukaanku hadda wuu furmay.', 'Seller approved and payment verified. The shop is now active.')
        : tr('Iibiyaha waa la ansixiyey. Dukaanku wuxuu furmi doonaa marka lacagta $5 la xaqiijiyo.', 'Seller approved. The shop will open after the $5 subscription is verified.'));
      await loadAdminData();
    } catch (e: any) {
      Alert.alert('IMSIYA Admin', e.message || tr('Ansixinta way fashilantay.', 'Approval failed.'));
    }
  };

  const updateOrderTrackingStatus = async (orderId: string, nextStatus: 'processing' | 'shipped' | 'delivered') => {
    if (!session?.user?.id) {
      Alert.alert('IMSIYA', tr('Fadlan marka hore gal akoonkaaga.', 'Please sign in first.'));
      return;
    }
    try {
      const { data, error } = await supabase
        .from('orders')
        .update({ status: nextStatus })
        .eq('id', orderId)
        .eq('payment_status', 'paid')
        .select('id')
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error(tr('Dalabka lama helin ama xaq uma lihid inaad xaaladdiisa beddesho.', 'Order not found or you are not allowed to change its status.'));
      if (isAdmin) await loadAdminData();
      if (myShop) await loadMySellerOrders();
      await loadMyOrders();
      Alert.alert('IMSIYA', tr('Xaaladda dalabka waa la cusboonaysiiyey.', 'Order status updated.'));
    } catch (e: any) {
      Alert.alert('IMSIYA', e.message || tr('Xaaladda dalabka lama beddeli karin.', 'Could not update order status.'));
    }
  };

  const loadMySellerProducts = async () => {
    if (!session?.user?.id) { setSellerProducts([]); return; }
    setSellerProductsLoading(true);
    try {
      const { data, error } = await supabase
        .from('products')
        .select('id, name, price, original_price, image_url, image_urls, stock, description, size_options, product_variants, categories(name)')
        .eq('seller_id', session.user.id)
        .eq('active', true)
        .order('created_at', { ascending: false });
      if (error) throw error;
      setSellerProducts((data || []).map((item: any) => ({
        id: item.id,
        name: item.name,
        price: Number(item.price || 0),
        original_price: item.original_price == null ? null : Number(item.original_price),
        image_url: item.image_url,
        image_urls: Array.isArray(item.image_urls) && item.image_urls.length ? item.image_urls : (item.image_url ? [item.image_url] : []),
        stock: Number(item.stock || 0),
        description: item.description || '',
        size_options: Array.isArray(item.size_options) ? item.size_options : [],
        product_variants: Array.isArray(item.product_variants) ? item.product_variants : [],
        category: Array.isArray(item.categories) ? item.categories[0]?.name || 'Other Products' : item.categories?.name || 'Other Products',
      })));
    } catch (e: any) {
      Alert.alert('IMSIYA', e.message || tr('Alaabta dukaanka lama soo qaadi karin.', 'Could not load shop products.'));
    } finally {
      setSellerProductsLoading(false);
    }
  };

  const pickProductImage = async (imageMode: 'fit' | 'crop') => {
    if (productImagePickerLock.current) return;
    if (productImages.length >= 5) {
      Alert.alert('IMSIYA', tr('Waxaad ku dari kartaa ugu badnaan 5 sawir.', 'You can add up to 5 photos.'));
      return;
    }
    productImagePickerLock.current = true;
    setProductImagePicking(true);
    try {
      if (Platform.OS !== 'web') {
        const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted) {
          Alert.alert('IMSIYA', tr('Fadlan oggolow in IMSIYA ay ka doorato sawirrada telefoonkaaga.', 'Please allow IMSIYA to access photos on your phone.'));
          return;
        }
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: imageMode === 'crop',
        ...(imageMode === 'crop' ? { aspect: [4, 3] as [number, number] } : {}),
        quality: 0.85,
        base64: true,
        allowsMultipleSelection: false,
      });
      const selectedAsset = !result.canceled ? result.assets?.[0] : undefined;
      if (selectedAsset?.uri) {
        setProductImages(current => {
          if (current.some(uri => uri === selectedAsset.uri) || current.length >= 5) return current;
          return [...current, selectedAsset.uri];
        });
        setProductImageMimeTypes(current => {
          if (productImages.some(uri => uri === selectedAsset.uri) || current.length >= 5) return current;
          return [...current, selectedAsset.mimeType || 'image/jpeg'];
        });
        setProductImageBase64s(current => {
          if (productImages.some(uri => uri === selectedAsset.uri) || current.length >= 5) return current;
          return [...current, selectedAsset.base64 || ''];
        });
      }
    } catch (e: any) {
      Alert.alert('IMSIYA', e.message || tr('Sawirka lama dooran karin.', 'Could not select the image.'));
    } finally {
      productImagePickerLock.current = false;
      setProductImagePicking(false);
    }
  };

  const chooseProductImageMode = () => {
    if (productImagePickerLock.current || productImagePicking || productImageUploading) return;
    // React Native Alert.alert does not open a choice dialog on the web.
    // Open the browser's file picker directly for web sellers.
    if (Platform.OS === 'web') {
      void pickProductImage('fit');
      return;
    }
    Alert.alert(
      tr('Sida sawirka loo hagaajinayo', 'Adjust product photo'),
      tr('Dooro habka sawirka ugu habboon alaabtaada.', 'Choose how you want the product photo to fit.'),
      [
        { text: tr('Sawirka oo dhan (Fit)', 'Show full photo (Fit)'), onPress: () => { void pickProductImage('fit'); } },
        { text: tr('Jar oo geesaha jiid (Crop)', 'Crop and drag the edges'), onPress: () => { void pickProductImage('crop'); } },
        { text: tr('Ka noqo', 'Cancel'), style: 'cancel' },
      ],
      { cancelable: true }
    );
  };

  const beginEditProduct = (product: Product) => {
    setEditingProductId(product.id);
    setProductName(product.name);
    setProductDescription(product.description || '');
    setProductPrice(String(product.price));
    setProductOriginalPrice(product.original_price != null ? String(product.original_price) : '');
    setProductStock(String(product.stock));
    setProductImages(product.image_urls?.length ? product.image_urls : (product.image_url ? [product.image_url] : []));
    setProductImageMimeTypes([]);
    setProductImageBase64s([]);
    setProductCategory(product.category);
    setProductCategoryIsShoes(isShoesProductCategory(product.category));
    setProductSizeOptions(product.size_options || []);
    const oldVariants = product.product_variants || [];
    setProductVariantColors([...new Set(oldVariants.map(v => v.label.split(' / ')[0]).filter(Boolean))]);
    setProductVariantModels([...new Set(oldVariants.map(v => v.label.split(' / ').slice(1).join(' / ')).filter(Boolean))]);
    setProductVariantDetails(Object.fromEntries(oldVariants.map(v => [v.label, { price: String(v.price), stock: String(v.stock), image_url: v.image_url || '' }])));
    setProductVariantColorImages(Object.fromEntries([...new Set(oldVariants.map(v => getVariantColorName(v.label)).filter(Boolean))].map(color => [color, oldVariants.find(v => getVariantColorName(v.label).toLowerCase() === color.toLowerCase() && v.image_url)?.image_url || ''])));
  };

  const deleteSellerProduct = (productId: string) => {
    Alert.alert(tr('Tirtir alaabta', 'Delete product'), tr('Ma hubtaa inaad tirtirayso alaabtan?', 'Are you sure you want to delete this product?'), [
      { text: 'Maya', style: 'cancel' },
      { text: tr('Haa, tirtir', 'Yes, delete'), style: 'destructive', onPress: async () => {
        try {
          const { data, error } = await supabase.from('products').update({ active: false }).eq('id', productId).eq('seller_id', session?.user?.id || '').select('id').maybeSingle();
          if (error) throw error;
          if (!data?.id) throw new Error(tr('Alaabta lama helin ama lama tirtiri karin.', 'Product was not found or could not be deleted.'));
          setSellerProducts(current => current.filter(item => item.id !== productId));
          await Promise.all([loadMySellerProducts(), loadProducts()]);
          Alert.alert('IMSIYA', tr('Alaabta waa la tirtiray.', 'Product deleted.'));
        } catch (e: any) {
          Alert.alert('IMSIYA', e.message || tr('Alaabta lama tirtiri karin.', 'Could not delete product.'));
        }
      } },
    ]);
  };

  const loadSellerWallet = async () => {
    if (!session?.user?.id) return;
    setWalletLoading(true);
    try {
      const [walletResult, transactionsResult, payoutsResult, payoutPhoneResult] = await Promise.all([
        supabase.from('seller_wallets').select('id, seller_id, balance, updated_at').eq('seller_id', session.user.id).maybeSingle(),
        supabase.from('wallet_transactions').select('id, amount, transaction_type, description, order_id, created_at').eq('seller_id', session.user.id).order('created_at', { ascending: false }).limit(50),
        supabase.from('payout_requests').select('id, amount, status, payout_method, payout_account, cyzora_payout_id, payout_fee, payout_wallet, created_at, processed_at, admin_note').eq('seller_id', session.user.id).order('created_at', { ascending: false }).limit(30),
        supabase.from('seller_payout_phone_requests').select('seller_id, phone, status, admin_note, submitted_at').eq('seller_id', session.user.id).maybeSingle(),
      ]);
      if (walletResult.error) throw walletResult.error;
      if (transactionsResult.error) throw transactionsResult.error;
      if (payoutsResult.error) throw payoutsResult.error;
      if (payoutPhoneResult.error) throw payoutPhoneResult.error;
      setPayoutPhoneRequest(payoutPhoneResult.data || null);
      if (payoutPhoneResult.data?.phone) setPayoutAccount(payoutPhoneResult.data.phone);
      setSellerWallet(walletResult.data || { balance: 0 });
      setSellerWalletTransactions(transactionsResult.data || []);
      setPayoutRequests(payoutsResult.data || []);
    } catch (e: any) {
      Alert.alert('IMSIYA Wallet', e.message || tr('Wallet-ka lama soo qaadi karin.', 'Could not load wallet.'));
    } finally {
      setWalletLoading(false);
    }
  };

  const saveSellerPayoutPhone = async () => {
    if (!session?.user?.id) return;
    const digits = String(payoutAccount || '').replace(/[^0-9]/g, '');
    let phone = digits;
    if (phone.startsWith('0')) phone = '254' + phone.slice(1);
    if (phone.startsWith('7') || phone.startsWith('1')) phone = '254' + phone;
    if (!/^254[17][0-9]{8}$/.test(phone)) {
      Alert.alert('IMSIYA Wallet', tr('Geli lambar M-Pesa oo sax ah.', 'Enter a valid M-Pesa phone number.'));
      return;
    }
    setPayoutSubmitting(true);
    try {
      const { data, error } = await supabase.from('seller_payout_phone_requests').upsert({
        seller_id: session.user.id,
        phone,
        status: 'pending',
        admin_note: null,
        submitted_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }, { onConflict: 'seller_id' }).select('seller_id, phone, status, submitted_at').single();
      if (error) throw error;
      setPayoutPhoneRequest(data);
      setPayoutAccount(phone);
      Alert.alert('IMSIYA Wallet', tr('Lambarka waa la gudbiyey. Admin ayaa xaqiijinaya.', 'Your number was submitted. An admin will verify it.'));
    } catch (e: any) {
      Alert.alert('IMSIYA Wallet', e.message || tr('Lambarka lama kaydin karin.', 'Could not save your number.'));
    } finally {
      setPayoutSubmitting(false);
    }
  };

  const requestSellerPayout = async () => {
    const amount = Number(payoutAmount);
    if (!Number.isFinite(amount) || amount < 30 || !Number.isInteger(amount)) {
      Alert.alert('IMSIYA Wallet', tr('Lacagta ugu yar waa KSh 30, waana inay noqotaa tiro dhan.', 'The minimum payout is KSh 30 and the amount must be a whole number.'));
      return;
    }
    if (!payoutAccount.trim()) {
      Alert.alert('IMSIYA Wallet', tr('Geli lambarka M-Pesa.', 'Enter your M-Pesa phone number.'));
      return;
    }
    setPayoutSubmitting(true);
    try {
      const { error } = await supabase.rpc('request_seller_payout', {
        p_amount: amount,
        p_method: payoutMethod,
        p_account: payoutAccount.trim(),
      });
      if (error) throw error;
      setPayoutAmount('');
      await loadSellerWallet();
      Alert.alert('IMSIYA Wallet', tr('Codsigaaga waa la diiwaangeliyey. Wuxuu sugayaa oggolaanshaha maamulka IMSIYA. Lacag lama diri doono ilaa maamulka ansixiyo.', 'Your request has been submitted and is waiting for IMSIYA admin approval. No money will be sent until the admin approves it.'));
    } catch (e: any) {
      const rawMessage = String(e?.message || '');
      const friendlyMessage =
        rawMessage.includes('Lacagta la codsaday way ka badan tahay hadhaaga la heli karo') ||
        rawMessage.includes('Hadhaaga wallet-ka kuma filna')
          ? tr('Hadhaagaagu kuguma filna. Fadlan geli lacag ka yar hadhaaga la heli karo.', 'Your available balance is below KSh 30. You need at least KSh 30 available to request a withdrawal.')
          : rawMessage.includes('Lacagta ugu yar')
            ? tr('Lacagta ugu yar ee la bixin karo waa KSh 30.', 'The minimum payout is KSh 30.')
            : rawMessage.includes('Geli lambar M-Pesa Kenya oo sax ah')
              ? tr('Geli lambar M-Pesa Kenya oo sax ah (07… ama 254…).', 'Enter a valid Kenyan M-Pesa number (07… or 254…).')
              : rawMessage || tr('Codsiga lacag-bixinta lama gudbin karin.', 'Could not submit payout request.');
      Alert.alert('IMSIYA Wallet', friendlyMessage);
    } finally {
      setPayoutSubmitting(false);
    }
  };

  const approvePayoutRequest = async (requestId: string) => {
    if (!isAdmin) return;
    setPayoutSubmitting(true);
    try {
      const { data, error } = await supabase.functions.invoke('create-cyzora-payout', { body: { request_id: requestId } });
      if (error) throw new Error(error.message || 'Could not submit the approved payout to Cyzora.');
      if (data?.error) throw new Error(String(data.error));
      await loadAdminData();
      Alert.alert('IMSIYA Admin', data?.status === 'paid'
        ? tr('Cyzora waxay xaqiijisay in lacagta la diray.', 'Cyzora confirmed the payout was paid.')
        : tr('Codsiga waa la ansixiyey, Cyzora-na way farsamaynaysaa.', 'Payout approved and sent to Cyzora for processing.'));
    } catch (e: any) {
      Alert.alert('IMSIYA Admin', localizedPayoutError(e?.message));
      await loadAdminData();
    } finally {
      setPayoutSubmitting(false);
    }
  };

  const updatePayoutRequestStatus = async (requestId: string, nextStatus: 'paid' | 'rejected') => {
    if (!isAdmin) return;
    try {
      const { error } = await supabase.rpc('admin_process_payout', {
        p_request_id: requestId,
        p_action: nextStatus,
      });
      if (error) throw error;
      await loadAdminData();
      Alert.alert('IMSIYA Admin', nextStatus === 'paid' ? tr('Lacag-bixinta waa la xaqiijiyey.', 'Payout marked as paid.') : tr('Codsiga waa la diiday.', 'The request was rejected.'));
    } catch (e: any) {
      Alert.alert('IMSIYA Admin', e.message || tr('Xaaladda codsiga lama beddeli karin.', 'Could not update request status.'));
    }
  };

  const loadMyShop = async () => {
    if (!session?.user?.id) {
      setMyShop(null);
      return;
    }

    setShopLoading(true);

    try {
      const { data, error } = await supabase
        .from('shops')
        .select('id, shop_name, description, phone, country, county, active')
        .eq('owner_id', session.user.id)
        .maybeSingle();

      if (error) throw error;

      setMyShop(data as Shop | null);
      if (data?.id) {
        const { data: notices, error: noticesError } = await supabase
          .from('shop_subscription_notifications')
          .select('id, notification_type, title, message, expires_at, created_at, read_at')
          .eq('shop_id', data.id)
          .order('created_at', { ascending: false })
          .limit(10);
        if (noticesError) throw noticesError;
        setShopSubscriptionNotifications(notices || []);
      } else {
        setShopSubscriptionNotifications([]);
      }
      await loadMySellerProducts();
      await loadSellerAdvertisementPayments();

      if (data) {
        setShopName(data.shop_name || '');
        setShopDescription(data.description || '');
        setShopPhone(data.phone || '');
        setShopCountry(data.country || 'Kenya');
        setShopCounty(data.county || '');
      } else {
        setShopPhone('');
        setShopCountry('Kenya');
        setShopCounty('');
      }
    } catch (e: any) {
      Alert.alert('IMSIYA', e.message || tr('Dukaanka lama soo qaadi karin.', 'Could not load shop.'));
    } finally {
      setShopLoading(false);
    }
  };

  const loadShopContactForProduct = async (product: Product) => {
    setSelectedShopContact(null);
    if (!product.seller_id) return;
    setSelectedShopContactLoading(true);
    try {
      const { data, error } = await supabase
        .from('shops')
        .select('shop_name, phone, active')
        .eq('owner_id', product.seller_id)
        .eq('active', true)
        .maybeSingle();
      if (error) throw error;
      const phone = String(data?.phone || '').trim();
      if (data?.active && phone) setSelectedShopContact({ shop_name: data.shop_name || '', phone });
    } catch (error) {
      console.warn('Could not load shop contact', error);
    } finally {
      setSelectedShopContactLoading(false);
    }
  };

  const handleIncomingLink = async (url: string | null) => {
    if (!url) return;
    try {
      const queryPart = url.includes('#')
        ? url.slice(url.indexOf('#') + 1)
        : url.includes('?') ? url.slice(url.indexOf('?') + 1) : '';
      const params = new URLSearchParams(queryPart);
      const linkError = params.get('error_description') || params.get('error');
      if (linkError) {
        setAuthMessage(decodeURIComponent(linkError.replace(/\+/g, ' ')));
        return;
      }

      const code = params.get('code');
      let authData: any = null;
      let authError: any = null;

      if (code) {
        const result = await supabase.auth.exchangeCodeForSession(code);
        authData = result.data;
        authError = result.error;
      } else {
        const accessToken = params.get('access_token');
        const refreshToken = params.get('refresh_token');
        if (!accessToken || !refreshToken) return;
        const result = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });
        authData = result.data;
        authError = result.error;
      }

      if (authError) throw authError;
      if (authData?.session) {
        setSession(authData.session);
        const linkType = params.get('type');
        if (linkType === 'recovery') {
          // A password-recovery link must open the new-password form, not the home screen.
          setPasswordRecoveryMode(true);
          setPassword('');
          setAuthMessage('');
          setScreen('profile');
        } else {
          setPasswordRecoveryMode(false);
          setScreen('home');
          setAuthMessage(tr('Iimaylka waa la xaqiijiyey. Ku soo dhowow IMSIYA!', 'Email verified. Welcome to IMSIYA!'));
        }
      }
    } catch (error: any) {
      setAuthMessage(error?.message || tr('Xaqiijinta iimaylka lama dhammaystiri karin.', 'Email verification could not be completed.'));
    }
  };

  useEffect(() => {
    let active = true;
    const receiveUrl = (url: string | null) => {
      if (active && url) void handleIncomingLink(url);
    };

    Linking.getInitialURL().then(receiveUrl).catch(error => {
      console.log('Initial auth link could not be read:', error?.message || error);
    });
    const subscription = Linking.addEventListener('url', event => receiveUrl(event.url));

    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  const signInOrSignUp = async () => {
    const cleanEmail = email.trim().toLowerCase();
    setAuthMessage('');

    if (authMode === 'signup' && !fullName.trim()) {
      setAuthMessage(tr('Fadlan geli magacaaga oo buuxa.', 'Please enter your full name.'));
      return;
    }

    if (!cleanEmail || !password) {
      setAuthMessage(tr('Geli email-ka iyo password-ka.', 'Enter your email and password.'));
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setAuthMessage(tr('Email-ka aad gelisay sax ma aha. Hubi email-ka.', 'The email address is invalid. Please check it.'));
      return;
    }

    if (authMode === 'signup' && password.length < 8) {
      setAuthMessage(tr('Password-ku waa inuu ahaadaa ugu yaraan 8 xaraf.', 'Password must be at least 8 characters.'));
      return;
    }

    setAuthLoading(true);

    try {
      if (authMode === 'signup') {
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            data: {
              full_name: fullName.trim(),
            },
            emailRedirectTo: Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.href.split('#')[0] : 'imsiya://',
          },
        });

        if (error) throw error;

        if (!data.user) {
          throw new Error(tr('Akoonka lama samayn. Fadlan mar kale isku day.', 'Account could not be created. Please try again.'));
        }

        if (!data.session) {
          setAuthMessage(tr('Diiwaangelinta waa la aqbalay. Fadlan email-kaaga ka xaqiiji link-ga la soo diray. Hubi Spam/Junk.', 'Registration accepted. Verify your email using the link we sent. Check Spam/Junk too.'));
        } else {
          setSession(data.session);
          setScreen('home');
          setAuthMessage(tr('Akoonkaaga waa la sameeyey. Ku soo dhowow IMSIYA!', 'Your account has been created. Welcome to IMSIYA!'));
        }
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
        if (error) throw error;
        if (!data.session) throw new Error(tr('Gelitaanku ma dhammaan. Mar kale isku day.', 'Sign-in did not complete. Please try again.'));
        setSession(data.session);
        setScreen('home');
      }
    } catch (e: any) {
      const status = Number(e?.status || 0);
      const errorCode = String(e?.code || '');
      const message = String(e?.message || '');

      if (
        authMode === 'signup' &&
        (status >= 500 || errorCode === 'unexpected_failure' ||
          /smtp|email provider|sending email|mail server/i.test(message))
      ) {
        setAuthMessage(tr('Diiwaangelintu ma dhammaan sababtoo ah server-ka email-ka xaqiijinta ayaa cilad leh. Maamulka waa inuu hagaajiyaa SMTP-ga Supabase.', 'Registration could not finish because the email verification server has an issue. The administrator must fix Supabase SMTP settings.'));
      } else {
        setAuthMessage(message || tr('Gelitaanka wuu fashilmay. Hubi xogtaada oo mar kale isku day.', 'Sign-in failed. Check your details and try again.'));
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const signInWithGoogle = async () => {
    setAuthLoading(true);
    setAuthMessage('');
    try {
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: 'imsiya://',
          skipBrowserRedirect: true,
        },
      });
      if (error) throw error;
      if (!data?.url) throw new Error(tr('Google login link lama helin.', 'Google sign-in link was not returned.'));
      await Linking.openURL(data.url);
    } catch (e: any) {
      setAuthMessage(e?.message || tr('Google laguma geli karin. Mar kale isku day.', 'Google sign-in could not start. Please try again.'));
    } finally {
      setAuthLoading(false);
    }
  };

  const saveRecoveredPassword = async () => {
    if (password.length < 8) {
      setAuthMessage(tr('Password-ku waa inuu ahaadaa ugu yaraan 8 xaraf.', 'Password must be at least 8 characters.'));
      return;
    }
    setAuthLoading(true);
    setAuthMessage('');
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      setPasswordRecoveryMode(false);
      setPassword('');
      setAuthMessage(tr('Password-kaaga cusub waa la kaydiyey.', 'Your new password has been saved.'));
      setScreen('home');
    } catch (e: any) {
      setAuthMessage(e?.message || tr('Password-ka lama beddeli karin. Mar kale isku day.', 'The password could not be changed. Please try again.'));
    } finally {
      setAuthLoading(false);
    }
  };

  const signOut = async () => {
    // Clear the visible app session first; never wait for a network round-trip
    // before returning the user to the sign-in screen.
    setSession(null);
    setProfileRole('');
    setScreen('home');
    setMyShop(null);
    setShopName('');
    setShopDescription('');
    setShopPhone('');
    setSelectedShopContact(null);
    setSellerProducts([]);
    setSellerWallet(null);
    setSellerWalletTransactions([]);
    setMyOrders([]);
    setSellerOrders([]);
    setCart([]);
    setFavoriteIds([]);
    setLocalDataReadyForUser(null);
    setAuthMessage('');
    setPassword('');
    setEmail('');
    setFullName('');

    try {
      const { error } = await supabase.auth.signOut({ scope: 'local' });
      if (error) console.log('Local sign out cleanup failed:', error.message);
    } catch (error: any) {
      console.log('Local sign out cleanup failed:', error?.message || error);
    }
  };

  const requestAccountDeletion = () => {
    if (!session?.user?.id) return;
    setAccountDeletionMessage('');
    setAccountDeletionModalOpen(true);
  };

  const submitAccountDeletionRequest = async () => {
    if (!session?.user?.id || accountDeletionSubmitting) return;
    setAccountDeletionSubmitting(true);
    try {
      const { error } = await supabase.from('account_deletion_requests').insert({
        requester_id: session.user.id,
        requester_email: session.user.email || null,
        status: 'pending',
      });
      if (error) {
        if (error.code === '23505') throw new Error(tr('Codsi tirtirid oo hore ayuu u sugayaa.', 'You already have an open account deletion request.'));
        throw error;
      }
      setAccountDeletionMessage(tr('Codsiga tirtirka waa la gudbiyey. Maamulka ayaa dib u eegaya.', 'Your account deletion request has been submitted for review.'));
    } catch (e: any) {
      setAccountDeletionMessage(e?.message || tr('Codsiga lama gudbin karin.', 'Could not submit your request.'));
    } finally {
      setAccountDeletionSubmitting(false);
    }
  };

  const updateAccountDeletionRequest = async (requestId: string, status: 'reviewing' | 'completed' | 'rejected') => {
    try {
      if (status === 'completed') {
        const { data, error } = await supabase.functions.invoke('process-account-deletion', { body: { request_id: requestId } });
        if (error) throw error;
        if (data?.error) throw new Error(data.error);
        Alert.alert('IMSIYA Admin', tr('Akoonka iyo xogtiisa gaarka ah waa la tirtiray; diiwaannada xisaab-celinta ee loo baahan yahay waa la hayey.', 'The account and personal profile were deleted; required transaction records were retained.'));
      } else {
        const { data, error } = await supabase.from('account_deletion_requests')
          .update({ status, processed_at: status === 'reviewing' ? null : new Date().toISOString() })
          .eq('id', requestId).select('id').maybeSingle();
        if (error) throw error;
        if (!data) throw new Error(tr('Codsiga lama helin ama awood uma lihid.', 'Request not found or permission denied.'));
      }
      await loadAdminData();
    } catch (e: any) {
      Alert.alert('IMSIYA Admin', e.message || tr('Xaaladda codsiga lama beddeli karin.', 'Could not update request status.'));
    }
  };

  const addToCart = (product: Product, variant?: ProductVariant) => {
    if ((product.product_variants?.length || 0) > 0 && !variant) {
      setSelectedProduct(product);
      setSelectedProductVariantId('');
      setSelectedShopContact(null);
      setScreen('product');
      void loadShopContactForProduct(product);
      return;
    }
    const chosenPrice = variant ? Number(variant.price) : product.price;
    const chosenStock = variant ? Number(variant.stock) : product.stock;
    if (chosenStock <= 0) {
      Alert.alert('IMSIYA', tr('Alaabtani hadda ma taallo.', 'This product is currently unavailable.'));
      return;
    }

    // Check stock against the latest cart state, not a possibly stale render.
    let stockLimitReached = false;
    setCart(current => {
      const cartLineId = `${product.id}:${variant?.id || 'base'}`;
      const existing = current.find(item => item.cartLineId === cartLineId);
      if (existing) {
        if (existing.quantity >= chosenStock) {
          stockLimitReached = true;
          return current;
        }
        return current.map(item =>
          item.cartLineId === cartLineId
            ? { ...item, quantity: item.quantity + 1, stock: chosenStock }
            : item
        );
      }
      return [...current, { ...product, price: chosenPrice, stock: chosenStock, quantity: 1, cartLineId, ...(variant ? { variant_id: variant.id, variant_label: variant.label } : {}) }];
    });

    if (stockLimitReached) {
      Alert.alert('IMSIYA', tr('Tirada alaabta intaas kama badnaan karto.', 'The quantity cannot exceed the available stock.'));
      return;
    }
    // Add silently: update the cart and its badge without a confirmation popup.
  };

  const changeQuantity = (cartLineId: string, amount: number) => {
    setCart(current =>
      current
        .map(item =>
          item.cartLineId === cartLineId
            ? { ...item, quantity: Math.min(item.stock, item.quantity + amount) }
            : item
        )
        .filter(item => item.quantity > 0)
    );
  };

  const cartTotal = cart.reduce(
    (total, item) => total + item.price * item.quantity,
    0
  );

  const createOrUpdateShop = async () => {
    if (!session?.user?.id) {
      Alert.alert('IMSIYA', tr('Marka hore akoonka gal.', 'Please sign in first.'));
      return;
    }

    if (!shopName.trim()) {
      Alert.alert('IMSIYA', tr('Geli magaca dukaanka.', 'Enter your shop name.'));
      return;
    }
    const normalizedShopCountry = shopCountry.trim();
    const normalizedShopCounty = shopCounty.trim();
    if (normalizedShopCountry.toLocaleLowerCase() === 'kenya' && !normalizedShopCounty) {
      Alert.alert('IMSIYA', tr('Fadlan dooro county-ga dukaankaagu ku yaallo.', 'Please select the county where your shop is located.'));
      return;
    }

    setShopLoading(true);

    try {
      // Seller approval is controlled by the administrator.
      // The app must never approve its own seller profile.
      const { error: sellerError } = await supabase
        .from('seller_profiles')
        .upsert(
          {
            id: session.user.id,
            shop_name: shopName.trim(),
            description: shopDescription.trim(),
          },
          {
            onConflict: 'id',
            ignoreDuplicates: false,
          }
        );

      if (sellerError) throw sellerError;

      // Upsert by the unique owner_id so an existing shop is updated,
      // even if the local myShop state has not finished loading yet.
      // Do not send active here: preserve the current approval/activation state.
      const { data, error } = await supabase
        .from('shops')
        .upsert(
          {
            owner_id: session.user.id,
            shop_name: shopName.trim(),
            description: shopDescription.trim(),
            phone: shopPhone.trim(),
            country: normalizedShopCountry,
            county: normalizedShopCountry.toLocaleLowerCase() === 'kenya' ? normalizedShopCounty : null,
          },
          {
            onConflict: 'owner_id',
            ignoreDuplicates: false,
          }
        )
        .select('id, shop_name, description, phone, country, county, active')
        .single();

      if (error) throw error;
      if (
        normalizedShopCountry.toLocaleLowerCase() === 'kenya' &&
        String(data?.county || '').trim().toLocaleLowerCase() !== normalizedShopCounty.toLocaleLowerCase()
      ) {
        throw new Error(tr('County-ga dukaanka lama kaydin. Fadlan mar kale isku day.', 'The shop county was not saved. Please try again.'));
      }
      setMyShop(data as Shop);

      Alert.alert(
        'IMSIYA',
        tr('Codsiga dukaanka waa la kaydiyey. Gudbi National ID ama Passport, bixi $5 bishii; maamulka ayaa xaqiijinaya aqoonsiga iyo lacagta.', 'Shop application saved. Submit your National ID or Passport and pay $5 per month; an administrator will verify your identity and payment.')
      );
    } catch (e: any) {
      Alert.alert('IMSIYA', e.message || tr('Dukaanka lama kaydin karin.', 'Could not save shop details.'));
    } finally {
      setShopLoading(false);
    }
  };

  const payShopSubscriptionCyzora = async () => {
    if (!session?.user?.id || !myShop?.id) {
      Alert.alert('IMSIYA', tr('Marka hore samee dukaankaaga.', 'Please create your shop first.'));
      return;
    }
    if (!subscriptionPhone.trim() || subscriptionPhone.replace(/[^0-9+]/g, '').length < 9) {
      Alert.alert('IMSIYA', tr('Geli lambarka M-Pesa ee Kenya.', 'Enter a valid Kenyan M-Pesa number.'));
      return;
    }
    setPaymentError('');
    setPaymentLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('create-cyzora-subscription', {
        body: { shop_id: myShop.id, phone: subscriptionPhone.trim() },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      if (!data?.success || !data?.charge_id) throw new Error(tr('Cyzora ma bilaabin lacag-bixinta.', 'Cyzora did not start the payment.'));
      Alert.alert(
        'IMSIYA',
        tr('Codsiga M-Pesa waa la diray. Geli PIN-ka marka prompt-ku yimaado. Dukaanku wuxuu furmayaa kaliya marka lacagta la xaqiijiyo.', 'M-Pesa prompt sent. Enter your PIN when prompted. Your shop opens only after the payment is verified.')
        + '\n$5 USD = KES ' + Number(data.amount_kes).toLocaleString('en-KE')
      );
    } catch (e: any) {
      let message = e?.message || tr('Lacag-bixinta lama bilaabi karin.', 'Could not start payment.');
      const status = e?.context?.status;
      if (status) {
        try {
          const response = typeof e.context.clone === 'function' ? e.context.clone() : e.context;
          const payload = await response.json();
          if (payload?.error && typeof payload.error === 'string') message = payload.error;
        } catch {}
      }
      setPaymentError(message);
      Alert.alert('IMSIYA', message);
    } finally {
      setPaymentLoading(false);
    }
  };

  const getProductVariantLabels = () => {
    const isWearable = isClothingProductCategory(productCategory) || productCategoryIsShoes || isShoesProductCategory(productCategory);
    const dimensions = isWearable ? productSizeOptions : productVariantModels;
    const options = productVariantColors.length && dimensions.length
      ? productVariantColors.flatMap(color => dimensions.map(option => `${color} / ${option}`))
      : productVariantColors.length ? productVariantColors : dimensions;
    return [...new Set(options)];
  };

  const addProduct = async () => {
    if (!session?.user?.id || !myShop?.id) {
      Alert.alert('IMSIYA', tr('Marka hore samee dukaankaaga.', 'Please create your shop first.'));
      return;
    }

    if (!myShop.active) {
      Alert.alert('IMSIYA', shopApprovalMessageFor(languageRef.current));
      return;
    }

    const price = Number(productPrice);
    const originalPrice = productOriginalPrice.trim() ? Number(productOriginalPrice) : null;
    const stock = Number(productStock);

    if (!productName.trim() || !productPrice.trim()) {
      Alert.alert('IMSIYA', tr('Geli magaca alaabta iyo qiimaheeda.', 'Enter the product name and price.'));
      return;
    }

    if (!Number.isFinite(price) || price <= 0) {
      Alert.alert('IMSIYA', tr('Qiimaha hadda sax ma aha.', 'The current price is invalid.'));
      return;
    }
    if (originalPrice !== null && (!Number.isFinite(originalPrice) || originalPrice <= price)) {
      Alert.alert('IMSIYA', deliveryTr('Qiimihii hore waa inuu ka sarreeyaa qiimaha hadda.', 'The original price must be higher than the current price.', 'Bei ya awali lazima iwe juu kuliko bei ya sasa.', 'يجب أن يكون السعر الأصلي أعلى من السعر الحالي.'));
      return;
    }

    if (!Number.isInteger(stock) || stock < 0) {
      Alert.alert('IMSIYA', tr('Tirada alaabtu sax ma aha.', 'The product quantity is invalid.'));
      return;
    }

    // Refresh categories at submit time so a delayed/failed screen load
    // cannot leave the seller with an empty or stale category list.
    const { data: freshCategories, error: categoriesError } = await supabase
      .from('categories')
      .select('id, name, parent_id');

    if (categoriesError) {
      Alert.alert('IMSIYA', categoriesError.message || tr('Qaybaha lama soo rari karin.', 'Could not load product categories.'));
      return;
    }

    const availableCategories = (freshCategories || []) as Category[];
    setCategoryRows(availableCategories);
    const selectedCategory = availableCategories.find(
      item => item.name.trim().toLocaleLowerCase() === productCategory.trim().toLocaleLowerCase()
    );

    if (!selectedCategory || (availableCategories.some(item => item.parent_id === selectedCategory.id) && selectedCategory.name !== 'All Sweets' && !isShoesCategoryName(selectedCategory.name))) {
      Alert.alert(
        'IMSIYA',
        tr('Qaybta alaabta lama helin. Fadlan dooro qayb kale oo mar kale isku day.', 'That category is unavailable. Please choose a category and try again.')
      );
      return;
    }

    setProductSaveError('');
    setAddingProduct(true);

    try {
      // Validate each color-photo assignment before uploading any files.
      // On web, Alert.alert is not rendered, so the inline error below is essential.
      const findColorPhoto = (color: string) => Object.entries(productVariantColorImages).find(
        ([key]) => key.trim().toLocaleLowerCase() === color.trim().toLocaleLowerCase()
      )?.[1] || '';
      const unassignedColors = productVariantColors.filter(color => !findColorPhoto(color) || !productImages.includes(findColorPhoto(color)));
      if (unassignedColors.length) {
        throw new Error(tr(
          'Sawir u dooro midab kasta: ' + unassignedColors.join(', '),
          'Choose a photo for each color: ' + unassignedColors.join(', ')
        ));
      }
      if (productImages.length < 1) throw new Error(tr('Fadlan ku dar ugu yaraan hal sawir.', 'Please add at least one photo.'));
      if (productImages.length > 5) throw new Error(tr('Ugu badnaan 5 sawir ayaa la oggol yahay.', 'A maximum of 5 photos is allowed.'));
      setProductImageUploading(productImages.some(uri => !/^https?:\/\//i.test(uri)));
      const savedImageUrls: string[] = [];
      const savedImageUrlByPhoto = new Map<string, string>();
      for (let index = 0; index < productImages.length; index++) {
        const originalPhoto = productImages[index];
        let imageUrl = originalPhoto.trim();
        if (imageUrl && !/^https?:\/\//i.test(imageUrl)) {
          const mimeType = String(productImageMimeTypes[index] || 'image/jpeg').toLowerCase().split(';')[0];
          let imageBuffer: ArrayBuffer;
          const selectedBase64 = productImageBase64s[index];
          if (selectedBase64) {
            const binary = typeof atob === 'function' ? atob(selectedBase64) : '';
            if (!binary) throw new Error('Sawirka lama akhrin karin. Fadlan mar kale dooro sawirka.');
            const bytes = new Uint8Array(binary.length);
            for (let byteIndex = 0; byteIndex < binary.length; byteIndex++) bytes[byteIndex] = binary.charCodeAt(byteIndex);
            imageBuffer = bytes.buffer;
          } else {
            const imageResponse = await fetch(imageUrl);
            if (!imageResponse.ok) throw new Error(tr('Sawirka telefoonka lama akhrin karin.', 'Could not read the image from your phone.'));
            imageBuffer = await imageResponse.arrayBuffer();
          }
          const extension = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : mimeType === 'image/jpeg' ? 'jpg' : '';
          if (!extension) throw new Error('Sawir kasta waa inuu noqdaa JPG, PNG ama WEBP.');
          if (imageBuffer.byteLength <= 0 || imageBuffer.byteLength > 5 * 1024 * 1024) throw new Error('Sawir kasta waa inuu ka yaraadaa 5 MB.');
          const imagePath = session.user.id + '/' + Date.now() + '-' + index + '-' + Math.random().toString(36).slice(2, 9) + '.' + extension;
          const { error: uploadError } = await supabase.storage.from('product-images').upload(imagePath, imageBuffer, {
            contentType: mimeType,
            cacheControl: '3600',
            upsert: false,
          });
          if (uploadError) throw uploadError;
          imageUrl = supabase.storage.from('product-images').getPublicUrl(imagePath).data.publicUrl;
        }
        if (imageUrl) {
          savedImageUrls.push(imageUrl);
          savedImageUrlByPhoto.set(originalPhoto, imageUrl);
        }
      }
      const savedImageUrl = savedImageUrls[0] || null;
      // Resolve color-photo selections case-insensitively. This prevents a selected
      // White/Black photo from being silently missed because of key casing/spacing.
      const getSelectedPhotoForColor = (color: string) => {
        const entry = Object.entries(productVariantColorImages).find(([key]) =>
          key.trim().toLocaleLowerCase() === color.trim().toLocaleLowerCase()
        );
        return entry?.[1] || '';
      };
      const productPayload = {
        seller_id: session.user.id,
        shop_id: myShop.id,
        category_id: selectedCategory.id,
        name: productName.trim(),
        description: productDescription.trim(),
        price,
        original_price: originalPrice,
        image_url: savedImageUrl,
        image_urls: savedImageUrls,
        stock,
        size_options: productSizeOptions,
        product_variants: getProductVariantLabels().map((label, index) => {
          const existing = sellerProducts.find(item => item.id === editingProductId)?.product_variants?.find(v => v.label === label);
          const details = productVariantDetails[label];
          const variantPrice = details?.price?.trim() ? Number(details.price) : price;
          const variantStock = details?.stock?.trim() ? Number(details.stock) : stock;
          if (!Number.isFinite(variantPrice) || variantPrice <= 0 || !Number.isInteger(variantStock) || variantStock < 0) throw new Error(`Invalid price or stock for option: ${label}`);
          const variantColor = getVariantColorName(label);
          const selectedColorPhoto = getSelectedPhotoForColor(variantColor);
          // Resolve the exact photo selected for this color. The picker may hold
          // either a fresh local URI or an already-uploaded public URL (edit mode).
          const selectedVariantImageUrl = selectedColorPhoto
            ? (savedImageUrlByPhoto.get(selectedColorPhoto) || selectedColorPhoto)
            : (details?.image_url || existing?.image_url || null);
          return { id: existing?.id || label.toLowerCase().replace(/[^a-z0-9]+/g, '-') || `option-${index}`, label, price: variantPrice, stock: variantStock, image_url: selectedVariantImageUrl };
        }),
      };
      const result = editingProductId
        ? await supabase.from('products').update(productPayload).eq('id', editingProductId).eq('seller_id', session.user.id)
        : await supabase.from('products').insert({ ...productPayload, active: true });
      if (result.error) throw result.error;

      setEditingProductId(null);
      setProductName('');
      setProductDescription('');
      setProductPrice('');
      setProductOriginalPrice('');
      setProductStock('10');
      setProductImages([]);
      setProductImageMimeTypes([]);
      setProductImageBase64s([]);
      setProductSizeOptions([]);
      setProductVariantColors([]);
      setProductVariantModels([]);
      setProductVariantDetails({});
      setProductVariantColorImages({});

      Alert.alert('IMSIYA', editingProductId ? tr('Alaabta waa la cusboonaysiiyey.', 'Product updated.') : tr('Alaabta waa lagu daray dukaanka.', 'Product added to your shop.'));
      await Promise.all([loadProducts(), loadMySellerProducts()]);
    } catch (e: any) {
      const message = e?.message || tr('Alaabta lama dari karin.', 'Could not add the product.');
      setProductSaveError(message);
      if (Platform.OS !== 'web') Alert.alert('IMSIYA', message);
    } finally {
      setAddingProduct(false);
      setProductImageUploading(false);
    }
  };

  const filteredProducts = products.filter(product => {
    const canonicalCategory = (value: string) => translateMarketplaceCategory(value, 'en').trim().toLocaleLowerCase();
    const matchesCategory =
      category === 'Dhammaan' || canonicalCategory(product.category) === canonicalCategory(category);

    const searchTerm = search.trim().toLocaleLowerCase();
    const matchesSearch = !searchTerm ||
      product.name.toLocaleLowerCase().includes(searchTerm) ||
      (product.shop_name || '').toLocaleLowerCase().includes(searchTerm);

    return matchesCategory && matchesSearch;
  });

  const toggleFavorite = (productId: string) => setFavoriteIds(current => current.includes(productId) ? current.filter(id => id !== productId) : [...current, productId]);

  const renderProduct = (product: Product, featured = false) => (
    <View key={product.id} style={[styles.productCard, featured && styles.featuredProductCard]}>
      <TouchableOpacity
        activeOpacity={0.82}
        onPress={() => {
          setSelectedProduct(product);
          setSelectedProductVariantId('');
          setSelectedShopContact(null);
          setScreen('product');
          void loadShopContactForProduct(product);
        }}
        accessibilityRole="button"
        accessibilityLabel={tr('Fur faahfaahinta alaabta', 'Open product details')}
      >
        {(product.image_urls?.[0] || product.image_url) ? (
          <Image
            source={{ uri: product.image_urls?.[0] || product.image_url! }}
            style={[styles.productImage, featured && styles.featuredProductImage]}
            resizeMode="cover"
          />
        ) : (
          <View style={[styles.imagePlaceholder, featured && styles.featuredProductImage]}>
            <Text style={styles.placeholderText}>🛍️</Text>
          </View>
        )}
        <Text numberOfLines={2} style={[styles.productName, featured && styles.featuredProductName]}>{product.name}</Text>
      </TouchableOpacity>
      {!!product.shop_name && <Text numberOfLines={1} style={[styles.productShopName, featured && styles.featuredProductShopName]}>{product.shop_name}</Text>}
      {!!product.shop_county && <Text numberOfLines={1} style={{ color: '#81758D', fontSize: 11, marginTop: 2 }}>📍 {product.shop_county}, {product.shop_country || 'Kenya'}</Text>}
      {!!product.product_variants?.some(variant => !!getVariantColorHex(variant.label)) && (
        <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginTop: 7, marginBottom: 2 }}>
          {[...new Map(product.product_variants.filter(variant => !!getVariantColorHex(variant.label)).map(variant => [getVariantColorName(variant.label).toLowerCase(), variant])).values()].slice(0, 7).map(variant => {
            const hex = getVariantColorHex(variant.label)!;
            return (
              <TouchableOpacity
                key={variant.id}
                accessibilityRole="button"
                accessibilityLabel={tr('Dooro midabka', 'Choose color') + ': ' + getVariantColorName(variant.label)}
                onPress={() => {
                  setSelectedProduct(product);
                  const chosenColorKey = getVariantColorName(variant.label).toLowerCase();
                  const matchingColorVariants = (product.product_variants || []).filter(item =>
                    getVariantColorName(item.label).toLowerCase() === chosenColorKey
                  );
                  // Prefer an in-stock variant that has its own color photo, so the tapped color
                  // immediately opens with that exact color image rather than another option's photo.
                  const colorChoice = matchingColorVariants.find(item => Number(item.stock) > 0 && !!item.image_url)
                    || matchingColorVariants.find(item => Number(item.stock) > 0)
                    || matchingColorVariants.find(item => !!item.image_url)
                    || variant;
                  setSelectedProductVariantId(colorChoice.id);
                  setSelectedShopContact(null);
                  setScreen('product');
                  void loadShopContactForProduct(product);
                }}
                style={{ width: featured ? 17 : 20, height: featured ? 17 : 20, borderRadius: 12, backgroundColor: hex, borderWidth: hex === '#FFFFFF' || hex === '#F4D03F' || hex === '#D8C3A5' ? 1 : 0, borderColor: '#B8AFC2', alignItems: 'center', justifyContent: 'center' }}
              >
                {hex === '#FFFFFF' ? <Text style={{ color: '#6B4AA0', fontSize: 10, fontWeight: '900' }}>✓</Text> : null}
              </TouchableOpacity>
            );
          })}
          {product.product_variants.filter(variant => !!getVariantColorHex(variant.label)).length > 7 ? <Text style={{ color: '#756B80', fontSize: 10 }}>+{product.product_variants.filter(variant => !!getVariantColorHex(variant.label)).length - 7}</Text> : null}
        </View>
      )}

      <TouchableOpacity style={[styles.favoriteToggle, featured && styles.featuredFavoriteToggle]} onPress={() => toggleFavorite(product.id)}><Text style={[styles.favoriteToggleText, featured && styles.featuredFavoriteToggleText]}>{favoriteIds.includes(product.id) ? '♥' : '♡'}</Text></TouchableOpacity>
      {!featured && <Text style={styles.productCategory}>{translateMarketplaceCategory(product.category, language)}</Text>}
      {!featured && <TouchableOpacity onPress={() => { setSelectedProduct(product);
          setSelectedProductVariantId(''); setSelectedShopContact(null); setScreen('product'); void loadShopContactForProduct(product); }} style={styles.productDetailsButton}>
        <Text style={styles.productDetailsButtonText}>{tr("Faahfaahin", "Details")}</Text>
      </TouchableOpacity>}
      <View style={[styles.productPriceRow, featured && styles.featuredProductPriceRow]}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={[styles.productPrice, featured && styles.featuredProductPrice]}>{money(product.product_variants?.length ? Math.min(...product.product_variants.map(v => Number(v.price))) : product.price, language)}</Text>
          {product.original_price != null && product.original_price > product.price ? <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 4 }}><Text style={{ color: '#8A8292', fontSize: 9, textDecorationLine: 'line-through' }}>{money(product.original_price, language)}</Text><Text style={{ color: '#16834A', fontSize: 9, fontWeight: '900' }}>-{Math.round((1 - product.price / product.original_price) * 100)}%</Text></View> : null}
        </View>
        <TouchableOpacity style={[styles.productCartIconButton, featured && styles.featuredProductCartIconButton, product.stock <= 0 && styles.disabledButton]} disabled={product.stock <= 0} onPress={() => addToCart(product)} accessibilityLabel={tr("Ku dar cart-ka", "Add to cart")}>
          <Text style={styles.productCartIconText}>🛒</Text>
        </TouchableOpacity>
      </View>
      {!featured && <Text style={styles.stockText}>
        {product.stock > 0 ? `${tr('Kaydka:', 'Stock:')} ${product.stock}` : tr('Waa dhammaatay', 'Out of stock')}
      </Text>}
      {!featured && <TouchableOpacity style={[styles.productAddButton, product.stock <= 0 && styles.disabledButton]} disabled={product.stock <= 0} onPress={() => addToCart(product)}>
        <Text style={styles.productAddButtonText}>{tr("Ku dar cart-ka", "Add to cart")}</Text>
      </TouchableOpacity>}
    </View>
  );


  const loadMarketRows = async (type = marketType) => {
    const { data, error } = await supabase.from('marketplace_listings').select('*').eq('listing_type', type).eq('status','open').order('created_at',{ascending:false}).limit(50);
    if (error) Alert.alert('IMSIYA', error.message); else setMarketRows(data || []);
  };
  const openMarketplace = async (type: 'cargo' | 'job') => {
    setMarketType(type);
    setMarketForm(false);
    setMarketChatListing(null);
    setMarketMessages([]);
    setMarketDraft('');
    setMarketRows([]);
    setCargoSection('requests');
    setCargoOffers([]);
    setCargoOfferListing(null);
    setScreen(type === 'cargo' ? 'cargo' : 'jobs');
    await loadMarketRows(type);
    if (type === 'cargo') await loadCargoDriverProfile();
  };
  const publishMarketRow = async () => {
    if (!session?.user?.id) { Alert.alert('IMSIYA', tr('Fadlan gal akoonkaaga.','Please sign in first.')); return; }
    if (!marketTitle.trim() || marketDesc.trim().length < 10 || !marketContact.trim() || (!marketWhatsApp.trim() && !marketPhone.trim())) { Alert.alert('IMSIYA',tr('Buuxi xogta muhiimka ah iyo lambarka xiriirka.','Complete the required details and a contact number.')); return; }
    if (marketType === 'cargo' && (!marketFrom.trim() || !marketTo.trim())) { Alert.alert('IMSIYA',tr('Geli meesha laga qaadayo iyo meesha loo dirayo.','Enter pickup and delivery locations.')); return; }
    if (marketType === 'cargo' && cargoWeight.trim() && (!Number.isFinite(Number(cargoWeight)) || Number(cargoWeight) <= 0)) { Alert.alert('IMSIYA', tr('Geli miisaan sax ah.','Enter a valid cargo weight.')); return; }
    if (marketType === 'job' && !marketSkill.trim()) { Alert.alert('IMSIYA',tr('Geli xirfadda loo baahan yahay.','Enter the required skill.')); return; }
    const budget = marketPay.trim() ? Number(marketPay) : null;
    if (budget !== null && (!Number.isFinite(budget) || budget < 0)) { Alert.alert('IMSIYA',tr('Lacag sax ah geli.','Enter a valid amount.')); return; }
    setMarketBusy(true);
    let cargoPhotoUrls:string[]=[];
    try { if(marketType==='cargo' && cargoImages.length) cargoPhotoUrls=await uploadCargoImages(); }
    catch(e:any){setMarketBusy(false);Alert.alert('IMSIYA',e.message||'Cargo photo upload failed.');return;}
    const { error } = await supabase.from('marketplace_listings').insert({
      owner_id:session.user.id, listing_type:marketType, title:marketTitle.trim(), description:marketDesc.trim(),
      origin:marketType==='cargo'?marketFrom.trim():null, destination:marketType==='cargo'?marketTo.trim():null,
      cargo_weight_kg:marketType==='cargo' && cargoWeight.trim()?Number(cargoWeight):null,
      vehicle_type_requested:marketType==='cargo'?cargoVehicleNeeded:null,
      cargo_image_urls:marketType==='cargo'?cargoPhotoUrls:[],
      skill_name:marketType==='job'?marketSkill.trim():null, experience:marketType==='job'?marketExperience.trim():null,
      budget, contact_name:marketContact.trim(), whatsapp_number:marketWhatsApp.trim()||null, phone_number:marketPhone.trim()||null
    });
    setMarketBusy(false);
    if(error){Alert.alert('IMSIYA',error.message);return;}
    setMarketForm(false); setMarketTitle(''); setMarketDesc(''); setMarketFrom(''); setMarketTo(''); setMarketSkill(''); setMarketExperience(''); setMarketPay(''); setMarketContact(''); setMarketWhatsApp(''); setMarketPhone(''); setCargoWeight(''); setCargoImages([]);
    await loadMarketRows(); Alert.alert('IMSIYA',tr('Waa la daabacay.','Published successfully.'));
  };
  const openMarketChat = async (row:any) => {
    if(!session?.user?.id){Alert.alert('IMSIYA',tr('Fadlan gal akoonkaaga.','Please sign in first.'));return;}
    setMarketChatListing(row); setMarketDraft('');
    const {data,error}=await supabase.from('marketplace_messages').select('*').eq('listing_id',row.id).or('sender_id.eq.'+session.user.id+',recipient_id.eq.'+session.user.id).order('created_at',{ascending:true}).limit(100);
    if(error) Alert.alert('IMSIYA',error.message); else setMarketMessages(data||[]);
  };
  const sendMarketChat = async () => {
    if(!marketChatListing||!marketDraft.trim()||!session?.user?.id)return;
    const other = marketChatListing.owner_id===session.user.id
      ? marketMessages.find(m=>m.sender_id!==session.user.id)?.sender_id
      : marketChatListing.owner_id;
    if(!other){Alert.alert('IMSIYA',tr('Qofka kale wali fariin ma soo dirin.','The other person has not messaged yet.'));return;}
    const {data,error}=await supabase.from('marketplace_messages').insert({listing_id:marketChatListing.id,sender_id:session.user.id,recipient_id:other,body:marketDraft.trim()}).select().single();
    if(error) Alert.alert('IMSIYA',error.message); else {setMarketMessages(v=>[...v,data]);setMarketDraft('');}
  };
  const pickCargoImages = async () => {
    if (cargoImages.length >= 3) { Alert.alert('IMSIYA', 'You can add up to 3 cargo photos.'); return; }
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) { Alert.alert('IMSIYA', tr('Oggolow sawirrada telefoonka.','Allow photo library access.')); return; }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes:['images'], allowsMultipleSelection:true, selectionLimit:3-cargoImages.length, quality:0.82 });
    if (result.canceled) return;
    const next = (result.assets||[]).filter(a=>a.uri).map(a=>({uri:a.uri,mimeType:a.mimeType||'image/jpeg'})).slice(0,3-cargoImages.length);
    setCargoImages(current=>[...current,...next]);
  };
  const uploadCargoImages = async () => {
    const urls:string[]=[];
    for (let i=0;i<cargoImages.length;i++) {
      const asset=cargoImages[i];
      const response=await fetch(asset.uri);
      if(!response.ok) throw new Error('Could not read cargo photo.');
      const buffer=await response.arrayBuffer();
      if(buffer.byteLength<=0 || buffer.byteLength>5*1024*1024) throw new Error('Each cargo photo must be 5 MB or less.');
      const mime=String(asset.mimeType||'image/jpeg').toLowerCase().split(';')[0];
      const ext=mime==='image/png'?'png':mime==='image/webp'?'webp':mime==='image/jpeg'?'jpg':'';
      if(!ext) throw new Error('Cargo photos must be JPG, PNG or WEBP.');
      const path=session!.user.id+'/cargo-'+Date.now()+'-'+i+'.'+ext;
      const {error}=await supabase.storage.from('product-images').upload(path,buffer,{contentType:mime,cacheControl:'3600',upsert:false});
      if(error) throw error;
      urls.push(supabase.storage.from('product-images').getPublicUrl(path).data.publicUrl);
    }
    return urls;
  };
  const submitCargoReview = async (booking:any) => {
    if(!session?.user?.id || booking.customer_id!==session.user.id || booking.status!=='delivered') return;
    const {error}=await supabase.from('cargo_reviews').insert({
      booking_id:booking.id, customer_id:session.user.id, driver_id:booking.driver_id,
      rating:cargoRating, comment:cargoReviewText.trim()||null
    });
    if(error){Alert.alert('IMSIYA',error.message);return;}
    setCargoReviewedBookingIds(v=>[...v,booking.id]);setCargoReviewText('');
    Alert.alert('IMSIYA',tr('Mahadsanid qiimeyntaada.','Thank you for your review.'));
  };
  const loadCargoDriverProfile = async () => {
    if (!session?.user?.id) return;
    const { data, error } = await supabase.from('cargo_driver_profiles').select('*').eq('user_id', session.user.id).maybeSingle();
    if (error) { Alert.alert('IMSIYA', error.message); return; }
    setCargoDriverProfile(data || null);
    if (data) {
      setCargoDriverName(data.full_name || '');
      setCargoDriverPhone(data.phone_number || '');
      setCargoVehicleType(data.vehicle_type || 'pickup');
      setCargoVehicleRegistration(data.vehicle_registration || '');
      setCargoCapacity(data.capacity_kg ? String(data.capacity_kg) : '');
      setCargoServiceAreas((data.service_areas || []).join(', '));
    }
  };
  const loadCargoVerifiedDrivers = async () => {
    const { data, error } = await supabase.from('cargo_driver_profiles').select('user_id,full_name,phone_number,vehicle_type,vehicle_registration,capacity_kg,service_areas').eq('verified', true).eq('active', true).order('updated_at',{ascending:false});
    if (error) { Alert.alert('IMSIYA', error.message); return; }
    setCargoVerifiedDrivers(data || []);
  };
  const loadCargoPendingDrivers = async () => {
    if (!isAdmin) return;
    const { data, error } = await supabase.from('cargo_driver_profiles').select('*').eq('verified', false).order('created_at',{ascending:false});
    if (error) { Alert.alert('IMSIYA', error.message); return; }
    setCargoPendingDrivers(data || []);
  };
  const verifyCargoDriver = async (driver:any) => {
    const { error } = await supabase.from('cargo_driver_profiles').update({ verified: true, updated_at: new Date().toISOString() }).eq('user_id', driver.user_id);
    if (error) { Alert.alert('IMSIYA', error.message); return; }
    await loadCargoPendingDrivers();
    Alert.alert('IMSIYA', 'Driver verified. They can now send transport offers.');
  };
  const saveCargoDriverProfile = async () => {
    if (!session?.user?.id) { Alert.alert('IMSIYA', tr('Fadlan gal akoonkaaga.','Please sign in first.')); return; }
    if (!cargoDriverName.trim() || !cargoDriverPhone.trim() || !cargoVehicleRegistration.trim()) {
      Alert.alert('IMSIYA', tr('Buuxi magaca, telefoonka iyo taarikada gaariga.','Enter your name, phone and vehicle registration.')); return;
    }
    const capacity = cargoCapacity.trim() ? Number(cargoCapacity) : null;
    if (capacity !== null && (!Number.isFinite(capacity) || capacity <= 0)) { Alert.alert('IMSIYA','Enter a valid vehicle capacity in kg.'); return; }
    setMarketBusy(true);
    const payload = {
      user_id: session.user.id, full_name: cargoDriverName.trim(), phone_number: cargoDriverPhone.trim(),
      vehicle_type: cargoVehicleType, vehicle_registration: cargoVehicleRegistration.trim().toUpperCase(),
      capacity_kg: capacity, service_areas: cargoServiceAreas.split(',').map(v=>v.trim()).filter(Boolean), active: true
    };
    const { data, error } = await supabase.from('cargo_driver_profiles').upsert(payload, { onConflict: 'user_id' }).select().single();
    setMarketBusy(false);
    if (error) { Alert.alert('IMSIYA', error.message); return; }
    setCargoDriverProfile(data);
    Alert.alert('IMSIYA', tr('Codsiga darawalka waa la kaydiyey. Maamulka ayaa xaqiijinaya ka hor intaadan qiime dirin.','Driver profile saved. Admin verification is required before you can send offers.'));
  };
  const loadCargoOffers = async (row:any) => {
    setCargoOfferListing(row); setCargoOffers([]);
    const { data, error } = await supabase.from('cargo_offers').select('*').eq('listing_id', row.id).order('created_at',{ascending:false});
    if (error) { Alert.alert('IMSIYA', error.message); return; }
    setCargoOffers(data || []);
    const driverIds=[...new Set((data||[]).map((o:any)=>o.driver_id))];
    if(driverIds.length){
      const {data:drivers}=await supabase.from('cargo_driver_profiles').select('user_id,full_name,phone_number,vehicle_type,vehicle_registration,verified,capacity_kg').in('user_id',driverIds);
      const map:Record<string,any>={};(drivers||[]).forEach((d:any)=>map[d.user_id]=d);setCargoOfferDrivers(map);
    }
  };
  const submitCargoOffer = async (row:any) => {
    if (!session?.user?.id) { Alert.alert('IMSIYA', tr('Fadlan gal akoonkaaga.','Please sign in first.')); return; }
    if (!cargoDriverProfile?.verified || !cargoDriverProfile?.active) { Alert.alert('IMSIYA', tr('Darawalka waa in marka hore la xaqiijiyaa.','Your driver profile must be verified before sending an offer.')); setCargoSection('driver'); return; }
    const price = Number(cargoOfferPrice);
    if (!Number.isFinite(price) || price <= 0) { Alert.alert('IMSIYA', tr('Geli qiime sax ah.','Enter a valid offer price.')); return; }
    const eta = cargoOfferEta.trim() ? Number(cargoOfferEta) : null;
    if (eta !== null && (!Number.isInteger(eta) || eta <= 0)) { Alert.alert('IMSIYA', 'Enter ETA in whole hours.'); return; }
    const { error } = await supabase.from('cargo_offers').insert({ listing_id: row.id, driver_id: session.user.id, price, currency: 'KES', eta_hours: eta, note: cargoOfferNote.trim() || null });
    if (error) { Alert.alert('IMSIYA', error.message); return; }
    setCargoOfferPrice(''); setCargoOfferEta(''); setCargoOfferNote('');
    Alert.alert('IMSIYA', tr('Qiimahaaga waa la diray.','Your transport offer has been sent.'));
    if (cargoOfferListing?.id === row.id) await loadCargoOffers(row);
  };
  const acceptCargoOffer = async (offer:any) => {
    if (!cargoOfferListing || !session?.user?.id) return;
    const { error } = await supabase.rpc('accept_cargo_offer', { p_offer_id: offer.id });
    if (error) { Alert.alert('IMSIYA', error.message); return; }
    Alert.alert('IMSIYA', tr('Darawalka waa la doortay. Dalabka rarista waa la ballamiyey.','Driver selected. Cargo booking created.'));
    await loadMarketRows('cargo');
    await loadCargoOffers(cargoOfferListing);
    await loadCargoBookings();
  };
  const loadCargoBookings = async () => {
    if (!session?.user?.id) return;
    const { data, error } = await supabase.from('cargo_bookings').select('*').or('customer_id.eq.'+session.user.id+',driver_id.eq.'+session.user.id).order('created_at',{ascending:false});
    if (error) Alert.alert('IMSIYA', error.message); else {
      setCargoBookings(data || []);
      const ids=(data||[]).map((b:any)=>b.id);
      if(ids.length){
        const [{data:reviews},{data:locations}] = await Promise.all([
          supabase.from('cargo_reviews').select('booking_id').in('booking_id',ids),
          supabase.from('cargo_tracking_locations').select('*').in('booking_id',ids),
        ]);
        setCargoReviewedBookingIds((reviews||[]).map((r:any)=>r.booking_id));
        setCargoTrackingLocations(Object.fromEntries((locations||[]).map((loc:any)=>[loc.booking_id,loc])));
      } else {
        setCargoTrackingLocations({});
      }
    }
  };
  const stopCargoGpsTracking = async () => {
    try {
      if (cargoGpsWatchRef.current) {
        cargoGpsWatchRef.current.remove();
        cargoGpsWatchRef.current = null;
      }
      if (Platform.OS !== 'web' && await Location.hasStartedLocationUpdatesAsync(CARGO_LOCATION_TASK)) {
        await Location.stopLocationUpdatesAsync(CARGO_LOCATION_TASK);
      }
      await AsyncStorage.multiRemove([CARGO_ACTIVE_BOOKING_KEY, CARGO_ACTIVE_DRIVER_KEY]);
    } catch (error:any) {
      console.log('Cargo GPS stop:', error?.message || error);
    }
  };

  const startCargoGpsTracking = async (booking:any) => {
    if (!session?.user?.id || booking.driver_id !== session.user.id) return;
    try {
      const activeBookingId = await AsyncStorage.getItem(CARGO_ACTIVE_BOOKING_KEY);
      const backgroundAlreadyRunning = Platform.OS !== 'web' && await Location.hasStartedLocationUpdatesAsync(CARGO_LOCATION_TASK);
      if (activeBookingId === booking.id && (backgroundAlreadyRunning || cargoGpsWatchRef.current)) return;
      const foreground = await Location.requestForegroundPermissionsAsync();
      if (foreground.status !== 'granted') {
        Alert.alert('IMSIYA Cargo', tr('Darawalku waa inuu oggolaadaa goobta GPS si macmiilku ula socdo rarista.','Allow location access so the customer can track this delivery.'));
        return;
      }
      await AsyncStorage.setItem(CARGO_ACTIVE_BOOKING_KEY, booking.id);
      await AsyncStorage.setItem(CARGO_ACTIVE_DRIVER_KEY, session.user.id);

      let backgroundStarted = false;
      if (Platform.OS !== 'web') {
        const allowBackground = await new Promise<boolean>(resolve => {
          Alert.alert(
            tr('GPS gadaal ka shaqaynaya','Background GPS tracking'),
            tr('Si macmiilku u arko gaariga marka aad app-ka ka baxdo, IMSIYA waxay u baahan tahay goobtaada inta raristu socoto. GPS-ku wuu istaagayaa marka rarista la dhammeeyo.','To let the customer follow the vehicle when you leave the app, IMSIYA needs your location during this delivery only. Tracking stops when the delivery is completed.'),
            [
              { text: tr('App-ka oo furan keliya','While app is open only'), onPress: () => resolve(false) },
              { text: tr('Sii wad','Continue'), onPress: () => resolve(true) },
            ]
          );
        });
        if (allowBackground) {
          const background = await Location.requestBackgroundPermissionsAsync();
          if (background.status === 'granted') {
            if (!(await Location.hasStartedLocationUpdatesAsync(CARGO_LOCATION_TASK))) {
              await Location.startLocationUpdatesAsync(CARGO_LOCATION_TASK, {
                accuracy: Location.Accuracy.Balanced,
                timeInterval: 8000,
                distanceInterval: 20,
                pausesUpdatesAutomatically: false,
                showsBackgroundLocationIndicator: true,
                foregroundService: {
                  notificationTitle: 'IMSIYA Cargo live tracking',
                  notificationBody: 'Your delivery location is being shared with the customer.',
                  notificationColor: '#6B4AA0',
                },
              });
            }
            backgroundStarted = true;
          }
        }
      }

      if (!backgroundStarted) {
        if (cargoGpsWatchRef.current) cargoGpsWatchRef.current.remove();
        cargoGpsWatchRef.current = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.Balanced, timeInterval: 8000, distanceInterval: 20 },
          async (location) => {
            await supabase.from('cargo_tracking_locations').upsert({
              booking_id: booking.id,
              driver_id: session.user.id,
              latitude: location.coords.latitude,
              longitude: location.coords.longitude,
              accuracy_m: location.coords.accuracy ?? null,
              heading: location.coords.heading ?? null,
              speed_mps: location.coords.speed ?? null,
              recorded_at: new Date(location.timestamp || Date.now()).toISOString(),
              updated_at: new Date().toISOString(),
            }, { onConflict: 'booking_id' });
          }
        );
      }
    } catch (error:any) {
      Alert.alert('IMSIYA Cargo', error?.message || 'Could not start GPS tracking.');
    }
  };

  useEffect(() => {
    const userId = session?.user?.id || null;
    if (cargoGpsSessionUserRef.current && !userId) void stopCargoGpsTracking();
    cargoGpsSessionUserRef.current = userId;
  }, [session?.user?.id]);

  useEffect(() => {
    if (screen !== 'cargo' || !['deliveries','tracking'].includes(cargoSection) || !session?.user?.id) return;
    const activeDriverBooking = cargoBookings.find((booking:any) =>
      booking.driver_id === session.user.id && ['picked_up', 'in_transit'].includes(booking.status)
    );
    if (activeDriverBooking) void startCargoGpsTracking(activeDriverBooking);
  }, [screen, cargoSection, cargoBookings, session?.user?.id]);

  const updateCargoProgress = async (booking:any, status:string) => {
    const patch:any = { status, updated_at: new Date().toISOString() };
    if (status === 'picked_up') patch.picked_up_at = new Date().toISOString();
    if (status === 'delivered') patch.delivered_at = new Date().toISOString();
    const { error } = await supabase.from('cargo_bookings').update(patch).eq('id', booking.id);
    if (error) { Alert.alert('IMSIYA', error.message); return; }
    if (booking.driver_id === session?.user?.id && (status === 'picked_up' || status === 'in_transit')) {
      await startCargoGpsTracking(booking);
    }
    if (booking.driver_id === session?.user?.id && status === 'delivered') {
      await stopCargoGpsTracking();
    }
    await loadCargoBookings();
  };

  useEffect(() => {
    if (screen !== 'cargo' || !['deliveries','tracking'].includes(cargoSection) || !cargoBookings.length) return;
    const channels = cargoBookings.map((booking:any) =>
      supabase.channel('cargo-gps-' + booking.id)
        .on('postgres_changes', {
          event: '*',
          schema: 'public',
          table: 'cargo_tracking_locations',
          filter: 'booking_id=eq.' + booking.id,
        }, (payload:any) => {
          const row = payload.new;
          if (row?.booking_id) setCargoTrackingLocations(current => ({ ...current, [row.booking_id]: row }));
        })
        .subscribe()
    );
    return () => { channels.forEach(channel => { void supabase.removeChannel(channel); }); };
  }, [screen, cargoSection, cargoBookings]);

  const renderMarketplace = (pageType: 'cargo' | 'job') => {
    const field:any={backgroundColor:themePalette.card,color:themePalette.text,borderWidth:1,borderColor:themePalette.border,borderRadius:12,padding:12,marginBottom:9,minHeight:46};
    const btn:any={backgroundColor:'#6B4AA0',padding:12,borderRadius:12,alignItems:'center',marginVertical:5};
    return <View style={{padding:14}}>
      <TouchableOpacity onPress={()=>{setMarketChatListing(null);setScreen('profile')}}><Text style={{color:'#6B4AA0',fontWeight:'900',marginBottom:12}}>← {tr('Dib u noqo','Back')}</Text></TouchableOpacity>
      <Text style={{fontSize:22,fontWeight:'900',color:themePalette.text,marginBottom:12}}>{pageType==='cargo'?'🚚 IMSIYA Cargo':'💼 Jobs & Skills'}</Text>
      {pageType==='cargo'?<View style={{flexDirection:'row',gap:7,flexWrap:'wrap',marginBottom:14,backgroundColor:themePalette.card,borderRadius:16,padding:8,borderWidth:1,borderColor:themePalette.border}}>{[['requests','＋ Post Cargo'],['driver','🚚 Find Drivers'],['offers','💬 Offers'],['deliveries','📦 My Deliveries'],['tracking','📍 GPS Tracking']].map(([key,label])=><TouchableOpacity key={key} onPress={()=>{setCargoSection(key as any);if(key==='deliveries'||key==='tracking')void loadCargoBookings();if(key==='driver'){void loadCargoDriverProfile();void loadCargoVerifiedDrivers();if(isAdmin)void loadCargoPendingDrivers();}}} style={{paddingVertical:10,paddingHorizontal:11,borderRadius:12,backgroundColor:cargoSection===key?'#6B4AA0':themePalette.page,borderWidth:1,borderColor:cargoSection===key?'#6B4AA0':themePalette.border}}><Text style={{color:cargoSection===key?'#fff':themePalette.text,fontWeight:'900',fontSize:12}}>{label}</Text></TouchableOpacity>)}</View>:null}
      {pageType==='cargo' && cargoSection==='driver'?<View style={{marginVertical:8}}>
        <View style={{backgroundColor:'#4D376B',padding:16,borderRadius:18,marginBottom:12}}><Text style={{color:'#E9DDF7',fontSize:11,fontWeight:'900',letterSpacing:1}}>IMSIYA TRANSPORT NETWORK</Text><Text style={{color:'#FFFFFF',fontSize:21,fontWeight:'900',marginTop:4}}>Find trusted cargo drivers</Text><Text style={{color:'#F2EAF8',fontSize:12,marginTop:5}}>Browse verified transport partners or register your vehicle to receive delivery requests.</Text></View>
        <View style={{backgroundColor:themePalette.card,padding:13,borderRadius:14,marginBottom:12,borderWidth:1,borderColor:themePalette.border}}><Text style={{color:themePalette.text,fontWeight:'900',fontSize:17,marginBottom:8}}>Verified Drivers · {cargoVerifiedDrivers.length}</Text><TouchableOpacity style={[btn,{alignSelf:'flex-start',paddingHorizontal:16}]} onPress={()=>void loadCargoVerifiedDrivers()}><Text style={{color:'#fff',fontWeight:'900'}}>Refresh drivers</Text></TouchableOpacity>{cargoVerifiedDrivers.map(d=><View key={d.user_id} style={{padding:12,backgroundColor:themePalette.page,borderRadius:12,marginTop:8,borderWidth:1,borderColor:themePalette.border}}><Text style={{color:themePalette.text,fontWeight:'900',fontSize:15}}>✓ {d.full_name}</Text><Text style={{color:themePalette.muted,marginTop:3}}>{String(d.vehicle_type||'').toUpperCase()} · {d.vehicle_registration}</Text><Text style={{color:themePalette.muted,fontSize:12,marginTop:3}}>Capacity: {d.capacity_kg?d.capacity_kg+' kg':'Not specified'} · {(d.service_areas||[]).join(', ')}</Text><View style={{flexDirection:'row',gap:8,marginTop:8}}><TouchableOpacity style={[btn,{flex:1,marginVertical:0}]} onPress={()=>Linking.openURL('tel:'+d.phone_number)}><Text style={{color:'#fff',fontWeight:'900'}}>☎ Call</Text></TouchableOpacity><TouchableOpacity style={[btn,{flex:1,marginVertical:0,backgroundColor:'#16834A'}]} onPress={()=>Linking.openURL('https://wa.me/'+String(d.phone_number||'').replace(/[^0-9]/g,''))}><Text style={{color:'#fff',fontWeight:'900'}}>WhatsApp</Text></TouchableOpacity></View></View>)}{cargoVerifiedDrivers.length===0?<Text style={{color:themePalette.muted,marginTop:8}}>No verified drivers are listed yet. Refresh to check again.</Text>:null}</View>
        <View style={{backgroundColor:themePalette.card,padding:13,borderRadius:14,marginVertical:8,borderWidth:1,borderColor:themePalette.border}}>
        <Text style={{color:themePalette.text,fontWeight:'900',fontSize:17,marginBottom:8}}>Register as a Transport Driver</Text>
        <TextInput style={field} placeholder="Driver full name" placeholderTextColor="#888" value={cargoDriverName} onChangeText={setCargoDriverName}/>
        <TextInput style={field} placeholder="Phone number (+254...)" keyboardType="phone-pad" placeholderTextColor="#888" value={cargoDriverPhone} onChangeText={setCargoDriverPhone}/>
        <Text style={{color:themePalette.text,fontWeight:'800',marginBottom:7}}>Vehicle type</Text>
        <View style={{flexDirection:'row',flexWrap:'wrap',gap:6,marginBottom:10}}>{[['bajaj','Bajaj'],['pickup','Pickup'],['van','Van'],['truck','Truck']].map(([v,label])=><TouchableOpacity key={v} onPress={()=>setCargoVehicleType(v)} style={{paddingVertical:8,paddingHorizontal:12,borderRadius:18,backgroundColor:cargoVehicleType===v?'#6B4AA0':themePalette.page,borderWidth:1,borderColor:themePalette.border}}><Text style={{color:cargoVehicleType===v?'#fff':themePalette.text,fontWeight:'800'}}>{label}</Text></TouchableOpacity>)}</View>
        <TextInput style={field} placeholder="Vehicle registration / number plate" placeholderTextColor="#888" value={cargoVehicleRegistration} onChangeText={setCargoVehicleRegistration}/>
        <TextInput style={field} placeholder="Vehicle capacity in kg (optional)" keyboardType="decimal-pad" placeholderTextColor="#888" value={cargoCapacity} onChangeText={setCargoCapacity}/>
        <TextInput style={field} placeholder="Service areas (e.g. Nairobi, Thika, Nakuru)" placeholderTextColor="#888" value={cargoServiceAreas} onChangeText={setCargoServiceAreas}/>
        {cargoDriverProfile?<Text style={{color:cargoDriverProfile.verified?'#16834A':'#B7791F',fontWeight:'800',marginBottom:8}}>{cargoDriverProfile.verified?'✓ Verified driver':'Verification pending — offers are locked'}</Text>:null}
        <TouchableOpacity disabled={marketBusy} style={btn} onPress={saveCargoDriverProfile}><Text style={{color:'#fff',fontWeight:'900'}}>{marketBusy?'Saving...':'Save Driver Profile'}</Text></TouchableOpacity>
        {isAdmin?<View style={{marginTop:15,borderTopWidth:1,borderTopColor:themePalette.border,paddingTop:12}}><Text style={{color:themePalette.text,fontWeight:'900',fontSize:16,marginBottom:8}}>Driver verification queue</Text><TouchableOpacity style={btn} onPress={()=>void loadCargoPendingDrivers()}><Text style={{color:'#fff',fontWeight:'900'}}>Refresh pending drivers</Text></TouchableOpacity>{cargoPendingDrivers.map(d=><View key={d.user_id} style={{padding:10,backgroundColor:themePalette.page,borderRadius:9,marginVertical:4}}><Text style={{color:themePalette.text,fontWeight:'800'}}>{d.full_name} · {d.vehicle_type} · {d.vehicle_registration}</Text><Text style={{color:themePalette.muted}}>{d.phone_number} · {(d.service_areas||[]).join(', ')}</Text><TouchableOpacity style={btn} onPress={()=>void verifyCargoDriver(d)}><Text style={{color:'#fff',fontWeight:'900'}}>Verify driver</Text></TouchableOpacity></View>)}</View>:null}
      </View></View>:null}
      {pageType==='cargo' && cargoSection==='deliveries'?<View style={{marginVertical:8}}>{cargoBookings.map(b=>{const gps=cargoTrackingLocations[b.id];const mapUrl=gps?('https://www.google.com/maps?q='+gps.latitude+','+gps.longitude+'&z=15&output=embed'):'';return <View key={b.id} style={{backgroundColor:themePalette.card,padding:12,borderRadius:12,marginBottom:8}}><Text style={{color:themePalette.text,fontWeight:'900'}}>Cargo booking · KES {b.agreed_price}</Text><Text style={{color:themePalette.muted,marginVertical:5}}>Status: {b.status.replace('_',' ')}</Text>{b.status==='picked_up'||b.status==='in_transit'?<View style={{marginVertical:8,padding:10,borderRadius:10,backgroundColor:themePalette.page}}><Text style={{color:themePalette.text,fontWeight:'900',marginBottom:6}}>{tr('La socodka GPS tooska ah','Live GPS tracking')}</Text>{gps? <><Text style={{color:themePalette.muted,fontSize:12,marginBottom:7}}>{tr('Cusboonaysiintii ugu dambeysay','Last update')}: {new Date(gps.updated_at||gps.recorded_at).toLocaleTimeString()}</Text>{Platform.OS!=='web'?<WebView source={{uri:mapUrl}} style={{height:220,borderRadius:9}} javaScriptEnabled domStorageEnabled originWhitelist={['*']}/>:<TouchableOpacity style={btn} onPress={()=>void Linking.openURL('https://www.google.com/maps?q='+gps.latitude+','+gps.longitude)}><Text style={{color:'#fff',fontWeight:'900'}}>{tr('Fur goobta tooska ah ee khariidadda','Open live location in Maps')}</Text></TouchableOpacity>}<TouchableOpacity style={[btn,{backgroundColor:themePalette.card,borderWidth:1,borderColor:themePalette.border}]} onPress={()=>void Linking.openURL('https://www.google.com/maps?q='+gps.latitude+','+gps.longitude)}><Text style={{color:themePalette.text,fontWeight:'800'}}>{tr('Ka fur Google Maps','Open in Google Maps')} ↗</Text></TouchableOpacity></>:<Text style={{color:themePalette.muted}}>{tr('Waxaa la sugayaa in darawalku GPS-ka wadaago…','Waiting for the driver to share GPS location…')}</Text>}</View>:null}{b.driver_id===session?.user?.id && b.status==='booked'?<TouchableOpacity style={btn} onPress={()=>void updateCargoProgress(b,'picked_up')}><Text style={{color:'#fff',fontWeight:'900'}}>Confirm Pickup & Start GPS</Text></TouchableOpacity>:null}{b.driver_id===session?.user?.id && b.status==='picked_up'?<TouchableOpacity style={btn} onPress={()=>void updateCargoProgress(b,'in_transit')}><Text style={{color:'#fff',fontWeight:'900'}}>Start Delivery</Text></TouchableOpacity>:null}{b.customer_id===session?.user?.id && b.status==='in_transit'?<TouchableOpacity style={btn} onPress={()=>void updateCargoProgress(b,'delivered')}><Text style={{color:'#fff',fontWeight:'900'}}>Confirm Delivery</Text></TouchableOpacity>:null}{b.customer_id===session?.user?.id && b.status==='delivered' && !cargoReviewedBookingIds.includes(b.id)?<View style={{marginTop:9,borderTopWidth:1,borderTopColor:themePalette.border,paddingTop:9}}><Text style={{color:themePalette.text,fontWeight:'900'}}>Rate your driver</Text><View style={{flexDirection:'row',gap:8,marginVertical:7}}>{[1,2,3,4,5].map(n=><TouchableOpacity key={n} onPress={()=>setCargoRating(n)}><Text style={{fontSize:25,color:n<=cargoRating?'#F5A623':'#999'}}>★</Text></TouchableOpacity>)}</View><TextInput style={field} placeholder="Write a review (optional)" placeholderTextColor="#888" value={cargoReviewText} onChangeText={setCargoReviewText}/><TouchableOpacity style={btn} onPress={()=>void submitCargoReview(b)}><Text style={{color:'#fff',fontWeight:'900'}}>Submit review</Text></TouchableOpacity></View>:null}</View>})}{cargoBookings.length===0?<Text style={{color:themePalette.muted}}>No cargo bookings yet.</Text>:null}</View>:null}
      {pageType==='cargo' && cargoSection==='tracking'?<View style={{marginVertical:8}}><View style={{backgroundColor:'#4D376B',padding:16,borderRadius:18,marginBottom:12}}><Text style={{color:'#E9DDF7',fontSize:11,fontWeight:'900',letterSpacing:1}}>LIVE DELIVERY MONITOR</Text><Text style={{color:'#FFFFFF',fontSize:21,fontWeight:'900',marginTop:4}}>GPS Tracking</Text><Text style={{color:'#F2EAF8',fontSize:12,marginTop:5}}>Track active deliveries while the driver shares their live location.</Text></View>{cargoBookings.filter(b=>['picked_up','in_transit'].includes(b.status)).map(b=>{const gps=cargoTrackingLocations[b.id];const mapUrl=gps?('https://www.google.com/maps?q='+gps.latitude+','+gps.longitude+'&z=15&output=embed'):'';return <View key={'tracking-'+b.id} style={{backgroundColor:themePalette.card,padding:13,borderRadius:14,marginBottom:10,borderWidth:1,borderColor:themePalette.border}}><Text style={{color:themePalette.text,fontWeight:'900',fontSize:15}}>📦 {b.status==='picked_up'?'Picked up':'On the way'} · KES {b.agreed_price}</Text><Text style={{color:themePalette.muted,marginTop:4}}>Booking: {b.id.slice(0,8).toUpperCase()}</Text>{gps?<><Text style={{color:'#16834A',fontWeight:'800',marginTop:8}}>● Live location updated {new Date(gps.updated_at||gps.recorded_at).toLocaleTimeString()}</Text>{Platform.OS!=='web'?<WebView source={{uri:mapUrl}} style={{height:230,borderRadius:10,marginTop:8}} javaScriptEnabled domStorageEnabled originWhitelist={['*']}/>:null}<TouchableOpacity style={btn} onPress={()=>void Linking.openURL('https://www.google.com/maps?q='+gps.latitude+','+gps.longitude)}><Text style={{color:'#fff',fontWeight:'900'}}>Open live location in Google Maps ↗</Text></TouchableOpacity></>:<Text style={{color:themePalette.muted,marginTop:8}}>Waiting for the driver to share GPS location…</Text>}</View>})}{cargoBookings.filter(b=>['picked_up','in_transit'].includes(b.status)).length===0?<View style={{backgroundColor:themePalette.card,padding:18,borderRadius:14,borderWidth:1,borderColor:themePalette.border}}><Text style={{color:themePalette.text,fontWeight:'900'}}>No active deliveries to track</Text><Text style={{color:themePalette.muted,marginTop:5}}>When a driver confirms pickup, the active delivery will appear here.</Text></View>:null}</View>:null}
      {(pageType==='job' || ['requests','offers'].includes(cargoSection))?<>{(pageType==='job' || cargoSection==='requests')?<><TouchableOpacity style={btn} onPress={()=>setMarketForm(v=>!v)}><Text style={{color:'#fff',fontWeight:'900'}}>{marketForm?tr('Xir','Close'):marketType==='cargo'?'+ Post Cargo Order':'+ Post Job / Skill'}</Text></TouchableOpacity>
      {marketForm?<View style={{backgroundColor:themePalette.card,padding:12,borderRadius:14,marginVertical:8}}>
        <TextInput style={field} placeholder={marketType==='cargo'?'Cargo title':'Job title'} placeholderTextColor="#888" value={marketTitle} onChangeText={setMarketTitle}/>
        <TextInput style={[field,{height:88,textAlignVertical:'top'}]} multiline placeholder={tr('Faahfaahin','Description')} placeholderTextColor="#888" value={marketDesc} onChangeText={setMarketDesc}/>
        {marketType==='cargo'?<><TextInput style={field} placeholder={tr('Meesha laga qaadayo','Pickup location')} placeholderTextColor="#888" value={marketFrom} onChangeText={setMarketFrom}/><TextInput style={field} placeholder={tr('Meesha loo dirayo','Delivery destination')} placeholderTextColor="#888" value={marketTo} onChangeText={setMarketTo}/><TextInput style={field} placeholder={tr('Miisaanka alaabta (kg)','Cargo weight (kg)')} keyboardType="decimal-pad" placeholderTextColor="#888" value={cargoWeight} onChangeText={setCargoWeight}/><TouchableOpacity style={[btn,{backgroundColor:themePalette.page,borderWidth:1,borderColor:themePalette.border}]} onPress={()=>void pickCargoImages()}><Text style={{color:themePalette.text,fontWeight:'800'}}>＋ Add cargo photos ({cargoImages.length}/3)</Text></TouchableOpacity>{cargoImages.map((img,i)=><View key={img.uri} style={{flexDirection:'row',alignItems:'center',marginBottom:5}}><Image source={{uri:img.uri}} style={{width:58,height:58,borderRadius:8}}/><TouchableOpacity onPress={()=>setCargoImages(v=>v.filter((_,j)=>j!==i))}><Text style={{color:'#B42318',fontWeight:'800',marginLeft:10}}>Remove</Text></TouchableOpacity></View>)}<Text style={{color:themePalette.text,fontWeight:'800',marginBottom:7}}>{tr('Nooca gaariga loo baahan yahay','Vehicle required')}</Text><View style={{flexDirection:'row',flexWrap:'wrap',gap:6,marginBottom:10}}>{[['any','Any'],['bajaj','Bajaj'],['pickup','Pickup'],['van','Van'],['truck','Truck']].map(([v,label])=><TouchableOpacity key={v} onPress={()=>setCargoVehicleNeeded(v)} style={{paddingVertical:8,paddingHorizontal:12,borderRadius:18,backgroundColor:cargoVehicleNeeded===v?'#6B4AA0':themePalette.page,borderWidth:1,borderColor:themePalette.border}}><Text style={{color:cargoVehicleNeeded===v?'#fff':themePalette.text,fontWeight:'800'}}>{label}</Text></TouchableOpacity>)}</View></>:<><TextInput style={field} placeholder={tr('Xirfadda loo baahan yahay','Required skill')} placeholderTextColor="#888" value={marketSkill} onChangeText={setMarketSkill}/><TextInput style={field} placeholder={tr('Khibradda','Experience')} placeholderTextColor="#888" value={marketExperience} onChangeText={setMarketExperience}/></>}
        <TextInput style={field} placeholder={tr('Lacagta / miisaaniyadda (ikhtiyaari)','Pay / budget (optional)')} keyboardType="decimal-pad" placeholderTextColor="#888" value={marketPay} onChangeText={setMarketPay}/>
        <TextInput style={field} placeholder={tr('Magaca qofka lala xiriirayo','Contact person name')} placeholderTextColor="#888" value={marketContact} onChangeText={setMarketContact}/>
        <TextInput style={field} placeholder="WhatsApp (+254...)" keyboardType="phone-pad" placeholderTextColor="#888" value={marketWhatsApp} onChangeText={setMarketWhatsApp}/>
        <TextInput style={field} placeholder={tr('Telefoon caadi ah','Regular phone number')} keyboardType="phone-pad" placeholderTextColor="#888" value={marketPhone} onChangeText={setMarketPhone}/>
        <TouchableOpacity disabled={marketBusy} style={btn} onPress={publishMarketRow}><Text style={{color:'#fff',fontWeight:'900'}}>{marketBusy?tr('Sug...','Please wait...'):tr('Daabac','Publish')}</Text></TouchableOpacity>
      </View>:null}
      {marketRows.filter(row=>row.listing_type===pageType).map(row=><View key={row.id} style={{backgroundColor:themePalette.card,borderWidth:1,borderColor:themePalette.border,borderRadius:14,padding:13,marginVertical:7}}>
        <Text style={{color:themePalette.text,fontSize:17,fontWeight:'900'}}>{row.title}</Text><Text style={{color:themePalette.muted,marginTop:5}}>{row.description}</Text>
        {row.listing_type==='cargo'?<>{(row.cargo_image_urls||[]).length>0?<ScrollView horizontal showsHorizontalScrollIndicator={false} style={{marginTop:8}}>{row.cargo_image_urls.map((url:string,i:number)=><Image key={url+i} source={{uri:url}} style={{width:112,height:86,borderRadius:9,marginRight:7}} resizeMode="cover"/>)}</ScrollView>:null}<Text style={{color:themePalette.text,marginTop:7}}>📍 {row.origin} → {row.destination}</Text>{row.cargo_weight_kg?<Text style={{color:themePalette.muted,marginTop:3}}>⚖ {row.cargo_weight_kg} kg</Text>:null}{row.vehicle_type_requested && row.vehicle_type_requested!=='any'?<Text style={{color:themePalette.muted,marginTop:3}}>🚚 Vehicle: {row.vehicle_type_requested}</Text>:null}</>:<Text style={{color:themePalette.text,marginTop:7}}>🧰 {row.skill_name} {row.experience||''}</Text>}
        {row.budget!=null?<Text style={{color:themePalette.text,fontWeight:'800',marginTop:5}}>KES {row.budget}</Text>:null}
        <Text style={{color:themePalette.muted,marginTop:5}}>{tr('La xiriir:','Contact:')} {row.contact_name}</Text>
        <View style={{flexDirection:'row',gap:7,flexWrap:'wrap',marginTop:9}}>
          {row.whatsapp_number?<TouchableOpacity style={[btn,{flex:1}]} onPress={()=>Linking.openURL('https://wa.me/'+row.whatsapp_number.replace(/[^0-9]/g,''))}><Text style={{color:'#fff',fontWeight:'900'}}>WhatsApp</Text></TouchableOpacity>:null}
          {row.phone_number?<TouchableOpacity style={[btn,{flex:1}]} onPress={()=>Linking.openURL('tel:'+row.phone_number)}><Text style={{color:'#fff',fontWeight:'900'}}>☎ {tr('Wac','Call')}</Text></TouchableOpacity>:null}
          <TouchableOpacity style={[btn,{flex:1}]} onPress={()=>void openMarketChat(row)}><Text style={{color:'#fff',fontWeight:'900'}}>💬 Chat</Text></TouchableOpacity>
        </View>
      </View>)}
      </>:null}
      {pageType==='cargo' && cargoSection==='offers' && marketRows.filter(row=>row.listing_type==='cargo').map(row=><View key={'cargo-actions-'+row.id} style={{backgroundColor:themePalette.card,borderRadius:12,padding:12,marginTop:5,borderWidth:1,borderColor:themePalette.border}}>
        <TouchableOpacity onPress={()=>void loadCargoOffers(row)}><Text style={{color:'#6B4AA0',fontWeight:'900'}}>View transport offers · {row.title}</Text></TouchableOpacity>
        {cargoOfferListing?.id===row.id?<View style={{marginTop:7}}>{cargoOffers.map(o=><View key={o.id} style={{padding:8,borderRadius:8,backgroundColor:themePalette.page,marginVertical:3}}><Text style={{color:themePalette.text,fontWeight:'800'}}>KES {o.price} · {o.status}</Text><Text style={{color:themePalette.muted,fontSize:12}}>{cargoOfferDrivers[o.driver_id]?.full_name||'Driver'} · {cargoOfferDrivers[o.driver_id]?.vehicle_type||'Vehicle'} · {cargoOfferDrivers[o.driver_id]?.vehicle_registration||''}</Text>{o.eta_hours?<Text style={{color:themePalette.muted,fontSize:12}}>Estimated time: {o.eta_hours} hours</Text>:null}{o.note?<Text style={{color:themePalette.text,fontSize:12,marginTop:3}}>{o.note}</Text>:null}{cargoOfferDrivers[o.driver_id]?.phone_number?<TouchableOpacity onPress={()=>Linking.openURL('tel:'+cargoOfferDrivers[o.driver_id].phone_number)}><Text style={{color:'#6B4AA0',fontWeight:'800'}}>☎ {cargoOfferDrivers[o.driver_id].phone_number}</Text></TouchableOpacity>:null}{row.owner_id===session?.user?.id && o.status==='pending'?<TouchableOpacity style={[btn,{marginTop:4}]} onPress={()=>void acceptCargoOffer(o)}><Text style={{color:'#fff',fontWeight:'900'}}>Accept this offer</Text></TouchableOpacity>:null}</View>)}{cargoOffers.length===0?<Text style={{color:themePalette.muted}}>No offers yet.</Text>:null}</View>:null}
        {row.owner_id!==session?.user?.id?<View style={{flexDirection:'row',gap:6,alignItems:'center',marginTop:8}}><View style={{flex:1}}><TextInput style={field} placeholder="Your price (KES)" keyboardType="decimal-pad" placeholderTextColor="#888" value={cargoOfferPrice} onChangeText={setCargoOfferPrice}/><TextInput style={field} placeholder="Estimated delivery hours" keyboardType="number-pad" placeholderTextColor="#888" value={cargoOfferEta} onChangeText={setCargoOfferEta}/><TextInput style={field} placeholder="Offer note (optional)" placeholderTextColor="#888" value={cargoOfferNote} onChangeText={setCargoOfferNote}/></View><TouchableOpacity style={[btn,{marginVertical:0}]} onPress={()=>void submitCargoOffer(row)}><Text style={{color:'#fff',fontWeight:'900'}}>Make Offer</Text></TouchableOpacity></View>:null}
      </View>)}
      {marketChatListing?<View style={{backgroundColor:themePalette.card,borderRadius:14,padding:12,marginTop:12}}>
        <Text style={{color:themePalette.text,fontWeight:'900'}}>Chat · {marketChatListing.title}</Text>
        <ScrollView style={{maxHeight:170,marginVertical:8}}>{marketMessages.map(m=><Text key={m.id} style={{color:themePalette.text,padding:8,marginVertical:3,backgroundColor:m.sender_id===session?.user?.id?'#E9DDF7':themePalette.page,borderRadius:9}}>{m.body}</Text>)}</ScrollView>
        <TextInput style={field} placeholder={tr('Qor fariin...','Write a message...')} placeholderTextColor="#888" value={marketDraft} onChangeText={setMarketDraft}/>
        <TouchableOpacity style={btn} onPress={sendMarketChat}><Text style={{color:'#fff',fontWeight:'900'}}>{tr('Dir','Send')}</Text></TouchableOpacity>
      </View>:null}</>:null}
    </View>;
  };

  const loadCountyShops = async (county: string) => {
    setCountyShopsLoading(true);
    setCountyShopRows([]);
    try {
      const { data, error } = await supabase
        .from('shops')
        .select('id, owner_id, shop_name, description, phone, country, county, active, identity_verified')
        .eq('active', true)
        .ilike('country', 'Kenya')
        .ilike('county', county)
        .order('shop_name', { ascending: true });
      if (error) throw error;
      setCountyShopRows(data || []);
    } catch (error: any) {
      console.warn('County shops could not be loaded:', error?.message || error);
      setCountyShopRows([]);
    } finally {
      setCountyShopsLoading(false);
    }
  };

  const renderCountyShops = () => (
    <View style={{ paddingBottom: 28 }}>
      <TouchableOpacity onPress={() => { setScreen('home'); }} style={{ alignSelf: 'flex-start', paddingVertical: 9, paddingHorizontal: 14, borderRadius: 18, backgroundColor: '#F1EAF8', marginBottom: 14 }}>
        <Text style={{ color: '#5A3788', fontWeight: '900' }}>← {tr('Ku noqo suuqa', 'Back to marketplace')}</Text>
      </TouchableOpacity>
      <Text style={styles.sectionTitle}>{selectedDiscoveryCounty} {tr('Dukaamada', 'Shops')}</Text>
      <Text style={[styles.shopStatusText, { marginTop: 3, marginBottom: 14 }]}>{tr('Dukaamada ka diiwaangashan county-gan.', 'Shops registered in this county.')}</Text>
      {countyShopsLoading ? <ActivityIndicator size="large" color="#6B4AA0" /> : countyShopRows.length === 0 ? (
        <Text style={styles.emptyText}>{tr('Weli dukaamo kama diiwaangashana county-gan.', 'No active shops are registered in this county yet.')}</Text>
      ) : countyShopRows.map((shop: any) => (
        <View key={shop.id} style={{ backgroundColor: themePalette.card, borderWidth: 1, borderColor: themePalette.border, borderRadius: 16, padding: 15, marginBottom: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
            <Text style={{ color: themePalette.text, fontSize: 17, fontWeight: '900' }}>{shop.shop_name}</Text>
            {shop.identity_verified ? <Text style={{ color: '#176B35', fontSize: 11, fontWeight: '900', backgroundColor: '#EAF7EE', paddingHorizontal: 7, paddingVertical: 3, borderRadius: 8 }}>✓ {tr('La xaqiijiyey', 'Verified')}</Text> : null}
          </View>
          <Text style={{ color: themePalette.muted, fontSize: 12, marginTop: 4 }}>📍 {shop.county}, Kenya</Text>
          {shop.description ? <Text style={{ color: themePalette.text, fontSize: 13, marginTop: 8 }}>{shop.description}</Text> : null}
          <TouchableOpacity style={[styles.secondaryButton, { marginTop: 12 }]} onPress={() => { setSearch(''); setCategory('Dhammaan'); setProductsPage(0); setProductsHasMore(true); setScreen('category-products'); void loadProducts(true, 'Dhammaan', 'Kenya', selectedDiscoveryCounty); }}>
            <Text style={styles.secondaryButtonText}>{tr('Eeg alaabta dukaamada county-gan', 'Browse products in this county')}</Text>
          </TouchableOpacity>
          {shop.phone ? <TouchableOpacity onPress={() => Linking.openURL('tel:' + shop.phone)} style={{ marginTop: 10 }}><Text style={{ color: '#6B4AA0', fontWeight: '800' }}>☎ {shop.phone}</Text></TouchableOpacity> : null}
        </View>
      ))}
    </View>
  );

  const renderHome = () => (
    <>
      <View style={styles.homeSearchWrap}>
        <View style={styles.homeSearchPill}>
          <Text style={styles.searchGlyph}>⌕</Text>
          <TextInput
            style={[styles.searchInput, styles.homeSearchInput]}
            placeholder={deliveryTr('Raadi badeecooyin, magacyo summadeed iyo dukaamo...', 'Search products, brands and shops...', 'Tafuta bidhaa, chapa na maduka...', 'ابحث عن المنتجات والعلامات التجارية والمتاجر...')}
            placeholderTextColor="#77717F"
            value={search}
            onFocus={() => { setCategory('Dhammaan'); setScreen('product-search'); if (products.length === 0 && !productsLoading) void loadProducts(true, 'Dhammaan'); }}
            onChangeText={setSearch}
          />
          <TouchableOpacity style={styles.searchFilter} onPress={() => { loadProducts(); loadCategories(); }} accessibilityLabel="Search filters">
            <Text style={styles.searchFilterText}>☷</Text>
          </TouchableOpacity>
        </View>
      </View>

      {(() => {
        const ad = activeAdvertisements.length > 0
          ? activeAdvertisements[activeAdvertisementIndex % activeAdvertisements.length]
          : null;
        const product = ad?.product as Product | undefined;
        const bannerImage = product?.image_urls?.[0] || product?.image_url || [
          'https://images.unsplash.com/photo-1529139574466-a303027c1d8b?w=1200&auto=format&fit=crop&q=85',
          'https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=1200&auto=format&fit=crop&q=85',
          'https://images.unsplash.com/photo-1584917865442-de89df76afd3?w=1200&auto=format&fit=crop&q=85',
        ][heroSlideIndex];
        const bannerContent = <>
          <Image source={{ uri: bannerImage }} style={styles.promoBackgroundImage} resizeMode="cover" />
          <View style={styles.promoImageShade} />
          {product ? (
            <View style={{ position: 'absolute', left: 16, right: 16, bottom: 28, zIndex: 2 }}>
              <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '900', letterSpacing: 1.2 }}>{tr('XAYEYSIIS', 'SPONSORED')}</Text>
              <Text numberOfLines={1} style={{ color: '#FFFFFF', fontSize: 20, fontWeight: '900', marginTop: 4 }}>{product.name}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                  <Text style={{ color: '#FFFFFF', fontSize: 14, fontWeight: '900' }}>{money(product.price, language)}</Text>
                  {product.original_price != null && product.original_price > product.price ? (
                    <Text style={{ color: '#FFFFFF', fontSize: 11, textDecorationLine: 'line-through', opacity: 0.9 }}>{money(product.original_price, language)}</Text>
                  ) : null}
                </View>
                <View style={{ backgroundColor: '#FFFFFF', borderRadius: 16, paddingVertical: 6, paddingHorizontal: 12, marginLeft: 8 }}>
                  <Text style={{ color: '#4D078C', fontSize: 11, fontWeight: '900' }}>{tr('Hadda iibso', 'Shop Now')} ›</Text>
                </View>
              </View>
            </View>
          ) : null}
          <View style={styles.promoDots}>
            {(activeAdvertisements.length > 0
              ? activeAdvertisements.map((_: any, index: number) => index)
              : [0, 1, 2]
            ).map((index: number) => (
              <View key={index} style={[styles.promoDot, (product ? activeAdvertisementIndex : heroSlideIndex) === index && styles.promoDotActive]} />
            ))}
          </View>
        </>;
        return product ? (
          <TouchableOpacity
            activeOpacity={0.92}
            onPress={() => {
              setSelectedProduct(product);
          setSelectedProductVariantId('');
              setSelectedShopContact(null);
              setScreen('product');
              void loadShopContactForProduct(product);
            }}
            style={styles.promoBanner}
            accessibilityRole="button"
            accessibilityLabel={tr('Fur badeecadda xayeysiiska ku jirta', 'Open advertised product')}
          >
            {bannerContent}
          </TouchableOpacity>
        ) : (
          <View style={styles.promoBanner}>
            {bannerContent}
          </View>
        );
      })()}


      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>{tr("Qaybaha", "Categories")}</Text>
        <TouchableOpacity onPress={() => { setCategory('Dhammaan'); setSearch(''); loadProducts(true, 'Dhammaan'); }}>
          <Text style={styles.seeAllText}>{tr("Dhammaan", "See All")} →</Text>
        </TouchableOpacity>
      </View>
      <View style={styles.homeCategoryGridTight}>
          {[
            { name: 'Fashion & Clothing', icon: '👗' },
            { name: 'Phones & Electronics', icon: '📱' },
            { name: 'Shoes & Bags', icon: '👟' },
            { name: 'Home & Kitchen', icon: '🏠' },
            { name: 'Beauty & Personal Care', icon: '🧴' },
            { name: 'Food & Groceries', icon: '🛒' },
            { name: 'Baby & Kids', icon: '🧸' },
            { name: 'Sports & Outdoors', icon: '⚽' },
            { name: 'Automotive', icon: '🚗' },
            { name: 'Books & Stationery', icon: '📚' },
            { name: 'Tools & Hardware', icon: '🛠️' },
            { name: 'Garden & Outdoor', icon: '🌱' },
            { name: 'All Sweets', icon: '🍬' },
          ].map(item => (
            <TouchableOpacity key={item.name} style={styles.homeCategoryCard} onPress={() => {
              const hasChildren = categoryRows.some(row => row.parent_id && categoryRows.some(parent => parent.id === row.parent_id && parent.name === item.name));
              if (hasChildren) { setCategoryParentOpen(item.name); setScreen('subcategories'); return; }
              setCategory(item.name); setCategoryParentOpen(null); setSearch(''); void loadProducts(true, item.name); setScreen('category-products');
            }}>
              <Text style={styles.homeCategoryIcon}>{item.icon}</Text>
              <Text style={styles.homeCategoryName}>{translateMarketplaceCategory(item.name, language)}</Text>
            </TouchableOpacity>
          ))}
      </View>

      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>{tr("Alaabta caanka ah", "Popular Products")}</Text>
        <TouchableOpacity onPress={() => { setCategory('Dhammaan'); setSearch(''); }}>
          <Text style={styles.seeAllText}>{tr("Eeg dhammaan", "See All")} →</Text>
        </TouchableOpacity>
      </View>

      {productsLoading ? (
        <ActivityIndicator size="large" color="#6B4AA0" />
      ) : productError ? (
        <Text style={styles.errorText}>{productError}</Text>
      ) : filteredProducts.length === 0 ? (
        <Text style={styles.emptyText}>{tr("Weli alaab lama helin.", "No products found yet.")}</Text>
      ) : (
        <View style={styles.productGrid}>
          {filteredProducts.map(product => renderProduct(product, true))}
        </View>
      )}

      {productsHasMore && !productsLoading && (
        <TouchableOpacity
          style={[styles.secondaryButton, { marginTop: 8, marginBottom: 18 }]}
          onPress={() => loadProducts(false)}
          disabled={productsLoadingMore}
        >
          {productsLoadingMore
            ? <ActivityIndicator size="small" color="#4D376B" />
            : <Text style={styles.secondaryButtonText}>{tr('Soo rar badeecooyin dheeraad ah', 'Load more products')}</Text>}
        </TouchableOpacity>
      )}
    </>
  );


  const renderSubcategories = () => {
    const parent = categoryRows.find(row => row.name === categoryParentOpen && !row.parent_id);
    const children = categoryRows.filter(row => row.parent_id === parent?.id);
    return (
      <View style={{ paddingBottom: 24 }}>
        <TouchableOpacity onPress={() => setScreen('home')} style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', paddingVertical: 9, paddingHorizontal: 14, borderRadius: 18, backgroundColor: '#F1EAF8', marginBottom: 16 }}>
          <Text style={{ color: '#5A3788', fontWeight: '900' }}>← {tr('Ku noqo Categories', 'Back to Categories')}</Text>
        </TouchableOpacity>
        <Text style={styles.sectionTitle}>{translateMarketplaceCategory(categoryParentOpen || '', language)}</Text>
        <Text style={[styles.shopStatusText, { marginTop: 4, marginBottom: 16 }]}>{tr('Dooro qaybta aad rabto inaad ka dukaameysato.', 'Choose a subcategory to browse products.')}</Text>
        <View style={styles.homeCategoryGrid}>
          {children.map(row => (
            <TouchableOpacity key={row.id} style={[styles.homeCategoryCard, { width: '23.5%', minHeight: 126, paddingHorizontal: 5, paddingVertical: 7, justifyContent: 'flex-start' }]} activeOpacity={0.82} onPress={() => {
              setCategory(row.name);
              setSearch('');
              setScreen('category-products');
              void loadProducts(true, row.name);
            }}>
              <Image
                source={{ uri: getSubcategoryImage(row.name) }}
                style={{ width: '100%', height: 76, borderRadius: 10, marginBottom: 6, backgroundColor: '#F1EAF8' }}
                resizeMode="cover"
              />
              <Text style={styles.homeCategoryName}>{translateMarketplaceCategory(row.name, language)}</Text>
            </TouchableOpacity>
          ))}
        </View>
        {children.length === 0 ? <Text style={styles.emptyText}>{tr('Qaybo hoose lama helin.', 'No subcategories found.')}</Text> : null}
      </View>
    );
  };

  const renderProductSearch = () => (
    <View style={{ paddingBottom: 24 }}>
      <TouchableOpacity onPress={() => { setSearch(''); setScreen('home'); }} style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', paddingVertical: 9, paddingHorizontal: 14, borderRadius: 18, backgroundColor: '#F1EAF8', marginBottom: 12 }}>
        <Text style={{ color: '#5A3788', fontWeight: '900' }}>← {tr('Ku noqo Hoyga', 'Back to Home')}</Text>
      </TouchableOpacity>
      <View style={styles.homeSearchPill}>
        <Text style={styles.searchGlyph}>⌕</Text>
        <TextInput
          style={[styles.searchInput, styles.homeSearchInput]}
          placeholder={deliveryTr('Raadi badeecooyin ama magac dukaan...', 'Search products or shop names...', 'Tafuta bidhaa au majina ya maduka...', 'ابحث عن المنتجات أو أسماء المتاجر...')}
          placeholderTextColor="#77717F"
          value={search}
          onChangeText={setSearch}
          autoFocus
          returnKeyType="search"
        />
        {search.length > 0 ? <TouchableOpacity onPress={() => setSearch('')} style={{ paddingHorizontal: 10 }}><Text style={{ color: '#6B4AA0', fontWeight: '800' }}>×</Text></TouchableOpacity> : null}
      </View>
      <Text style={[styles.sectionTitle, { marginTop: 18, marginBottom: 12 }]}>
        {search.trim() ? tr('Natiijooyinka raadinta', 'Search results') : tr('Badeecooyin laga heli karo dukaamada', 'Products available in shops')}
      </Text>
      {productsLoading ? <ActivityIndicator size="large" color="#6B4AA0" /> : productError ? <Text style={styles.errorText}>{productError}</Text> : filteredProducts.length === 0 ? <Text style={styles.emptyText}>{search.trim() ? tr('Wax natiijo ah lama helin.', 'No matching products found.') : tr('Weli badeecooyin lama helin.', 'No products available yet.')}</Text> : <View style={styles.productGrid}>{filteredProducts.map(product => renderProduct(product, true))}</View>}
      {productsHasMore && !productsLoading && filteredProducts.length > 0 ? <TouchableOpacity style={[styles.secondaryButton, { marginTop: 12 }]} onPress={() => loadProducts(false)} disabled={productsLoadingMore}>{productsLoadingMore ? <ActivityIndicator size="small" color="#4D376B" /> : <Text style={styles.secondaryButtonText}>{tr('Soo rar badeecooyin dheeraad ah', 'Load more products')}</Text>}</TouchableOpacity> : null}
    </View>
  );

  const renderCategoryProducts = () => (
    <View style={{ paddingBottom: 24 }}>
      <TouchableOpacity onPress={() => {
        const parent = categoryRows.find(row => row.name === category && !row.parent_id);
        if (parent) { setCategoryParentOpen(parent.name); setScreen('subcategories'); }
        else if (categoryParentOpen) setScreen('subcategories');
        else setScreen('home');
      }} style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', paddingVertical: 9, paddingHorizontal: 14, borderRadius: 18, backgroundColor: '#F1EAF8', marginBottom: 16 }}>
        <Text style={{ color: '#5A3788', fontWeight: '900' }}>← {tr('Ku noqo qaybaha', 'Back to categories')}</Text>
      </TouchableOpacity>
      <Text style={styles.sectionTitle}>{translateMarketplaceCategory(category, language)}</Text>
      <Text style={[styles.shopStatusText, { marginTop: 4, marginBottom: 16 }]}>{tr('Alaabta qaybtaan', 'Products in this category')}</Text>
      {productsLoading ? <ActivityIndicator size="large" color="#6B4AA0" /> : productError ? <Text style={styles.errorText}>{productError}</Text> : filteredProducts.length === 0 ? <Text style={styles.emptyText}>{tr('Weli alaab laguma darin qaybtan.', 'No products have been added to this category yet.')}</Text> : <View style={styles.productGrid}>{filteredProducts.map(product => renderProduct(product, true))}</View>}
      {productsHasMore && !productsLoading ? <TouchableOpacity style={[styles.secondaryButton, { marginTop: 12 }]} onPress={() => loadProducts(false)} disabled={productsLoadingMore}>{productsLoadingMore ? <ActivityIndicator size="small" color="#4D376B" /> : <Text style={styles.secondaryButtonText}>{tr('Soo rar badeecooyin dheeraad ah', 'Load more products')}</Text>}</TouchableOpacity> : null}
    </View>
  );

  const checkoutCart = async () => {
    setCheckoutMessage('');
    if (!session?.user?.id) {
      setCheckoutMessageType('error');
      setCheckoutMessage(tr('Marka hore akoonka gal.', 'Please sign in first.'));
      return;
    }
    if (cart.length === 0) {
      setCheckoutMessageType('error');
      setCheckoutMessage(tr("Cart-kaagu waa madhan yahay.", "Your cart is empty."));
      return;
    }
    if (!deliveryName.trim() || !deliveryPhone.trim() || !deliveryCounty.trim() || !deliveryTown.trim() || !deliveryAddress.trim()) {
      setCheckoutMessageType('error');
      setCheckoutMessage(tr('Fadlan buuxi magaca, telefoonka, county-ga, magaalada iyo cinwaanka gaarsiinta.', 'Please complete your name, phone, county, town and delivery address.'));
      return;
    }
    if (deliveryPhone.replace(/[^0-9+]/g, '').length < 9) {
      setCheckoutMessageType('error');
      setCheckoutMessage(tr('Geli telefoon sax ah.', 'Enter a valid phone number.'));
      return;
    }
    setCheckoutLoading(true);
    setCheckoutMessageType('info');
    setCheckoutMessage(tr('Codsiga lacag-bixinta waa la dirayaa...', 'Sending payment request...'));
    try {
      // Keep the customer's delivery details on their account so checkout can prefill them next time.
      const { error: profileSaveError } = await supabase.from('profiles').update({
        full_name: deliveryName.trim(),
        phone: deliveryPhone.trim(),
        delivery_county: deliveryCounty.trim(),
        delivery_town: deliveryTown.trim(),
        delivery_address: deliveryAddress.trim(),
        delivery_notes: deliveryNotes.trim() || null,
      }).eq('id', session.user.id);
      if (profileSaveError) throw profileSaveError;

      const isCyzora = true;
      const { data, error } = await supabase.functions.invoke(
        'create-cyzora-order',
        {
          body: {
            platform: Platform.OS === 'web' ? 'web' : 'native',
            delivery: {
              full_name: deliveryName.trim(),
              phone: deliveryPhone.trim(),
              county: deliveryCounty.trim(),
              town: deliveryTown.trim(),
              address: deliveryAddress.trim(),
              notes: deliveryNotes.trim() || null,
            },
            items: cart.map(item => ({ product_id: item.id, quantity: item.quantity, ...(item.variant_id ? { variant_id: item.variant_id } : {}) })),
          },
        }
      );
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      if (isCyzora) {
        if (!data?.success || !data?.charge_id) throw new Error(tr('Cyzora ma bilaabin lacag-bixinta.', 'Cyzora did not start the payment.'));
        setPaymentConfirmationOrderId(String(data.order_id));
        setCheckoutMessageType('info');
        setCheckoutMessage(tr('Codsiga M-Pesa waa la diray. Geli PIN-ka haddii telefoonkaagu ku weydiiyo. IMSIYA waxay sugaysaa xaqiijinta; ha ku celin lacag-bixinta.','M-Pesa prompt sent. Enter your PIN if your phone asks. IMSIYA is waiting for confirmation; do not pay again.') + ' ' + tr('Wadarta:', 'Total:') + ' KES ' + Number(data.amount_kes).toLocaleString('en-KE'));
        return;
      }
    } catch (e: any) {
      let message = e?.message || tr('Lacag-bixinta lama bilaabi karin.', 'Could not start payment.');
      const status = e?.context?.status;
      if (status) {
        try {
          const response = typeof e.context.clone === 'function' ? e.context.clone() : e.context;
          const payload = await response.json();
          if (payload?.error && typeof payload.error === 'string') message = payload.error;
        } catch {}
      }
      Alert.alert('IMSIYA', message);
    } finally {
      setCheckoutLoading(false);
    }
  };

  const loadMyOrders = async () => {
    if (!session?.user?.id) return;
    setOrdersLoading(true);
    try {
      const { data, error } = await supabase
        .from('orders')
        .select('id, total_amount, currency, status, payment_status, payment_method, cyzora_reference, cyzora_mpesa_receipt, created_at, delivery_full_name, delivery_phone, delivery_county, delivery_town, delivery_address, delivery_notes')
        .eq('customer_id', session.user.id)
        .order('created_at', { ascending: false })
        .limit(30);
      if (error) throw error;
      setMyOrders(data || []);
    } catch (e: any) {
      Alert.alert('IMSIYA', e.message || tr('Dalabyada lama soo qaadi karin.', 'Could not load orders.'));
    } finally {
      setOrdersLoading(false);
    }
  };

  useEffect(() => {
    if (!paymentConfirmationOrderId) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let attempts = 0;
    const checkPayment = async () => {
      try {
        const { data, error } = await supabase.from('orders').select('id, payment_status, cyzora_mpesa_receipt, cyzora_reference').eq('id', paymentConfirmationOrderId).eq('customer_id', session?.user?.id || '').maybeSingle();
        if (!active) return;
        if (error) throw error;
        if (data?.payment_status === 'paid') {
          const receipt = String(data.cyzora_mpesa_receipt || data.cyzora_reference || '');
          setCheckoutMessageType('success');
          setCheckoutMessage(tr('LACAGTA WAA LA XAQIIJIYEY! Dalabkaaga waa la helay. Caddeynta lacag-bixinta:', 'PAYMENT SUCCESSFUL! Your order is confirmed. Payment reference:') + ' ' + (receipt || String(data.id).slice(0, 12)));
          setCart([]);
          setPaymentConfirmationOrderId(null);
          void loadMyOrders();
          return;
        }
        attempts += 1;
        if (attempts < 90) timer = setTimeout(checkPayment, 5000);
      } catch (error: any) {
        console.log('Payment confirmation check:', error?.message || error);
        if (active && attempts++ < 90) timer = setTimeout(checkPayment, 7000);
      }
    };
    void checkPayment();
    return () => { active = false; if (timer) clearTimeout(timer); };
  }, [paymentConfirmationOrderId, session?.user?.id]);

  const loadMonthlyRewards = async () => {
    if (!session?.user?.id) { setMonthlyRewards([]); return; }
    setRewardsLoading(true);
    try {
      const { data, error } = await supabase.rpc('get_monthly_rewards_leaderboard');
      if (error) throw error;
      setMonthlyRewards(Array.isArray(data) ? data : []);
    } catch (e: any) {
      console.log('Monthly rewards could not load:', e?.message || e);
      setMonthlyRewards([]);
    } finally {
      setRewardsLoading(false);
    }
  };

  useEffect(() => {
    if (session?.user?.id) loadMonthlyRewards();
    else setMonthlyRewards([]);
  }, [session?.user?.id]);

  const loadMySellerOrders = async () => {
    if (!session?.user?.id) return;
    setSellerOrdersLoading(true);
    try {
      const { data, error } = await supabase
        .from('order_items')
        .select('id, order_id, product_id, quantity, unit_price, variant_details, products(name), orders(id, total_amount, currency, status, payment_status, payment_method, delivery_full_name, delivery_phone, delivery_county, delivery_town, delivery_address, delivery_notes, created_at)')
        .eq('seller_id', session.user.id)
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) throw error;
      setSellerOrders((data || []).filter((item: any) => item.orders));
    } catch (e: any) {
      Alert.alert('IMSIYA', e.message || tr('Dalabyada iibiyaha lama soo qaadi karin.', 'Could not load seller orders.'));
    } finally {
      setSellerOrdersLoading(false);
    }
  };

  const renderSellerWallet = () => {
    const walletGrossBalance = Number(sellerWallet?.balance || 0);
    const walletPendingAmount = payoutRequests
      .filter((request: any) => request.status === 'pending' || request.status === 'processing')
      .reduce((sum: number, request: any) => sum + Number(request.amount || 0), 0);
    const walletAvailableBalance = Math.max(0, walletGrossBalance - walletPendingAmount);
    const walletRecentPaidAmount = payoutRequests
      .filter((request: any) => request.status === 'paid')
      .reduce((sum: number, request: any) => sum + Number(request.amount || 0), 0);
    return (
    <View style={styles.walletScreen}>
      <View style={styles.walletTopRow}>
        <View>
          <Text style={styles.walletEyebrow}>{tr("IMSIYA IIBIYE", "IMSIYA SELLER")}</Text>
          <Text style={styles.sectionTitle}>{tr("Wallet-kayga", "My Wallet")}</Text>
        </View>
        <TouchableOpacity style={styles.walletBackButton} onPress={() => { LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut); setScreen('shop'); }}>
          <Text style={styles.walletBackText}>{tr("← Dukaankayga", "← My Shop")}</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.walletHero}>
        <View style={styles.walletHeroTop}>
          <Text style={styles.walletHeroLabel}>{tr("HADHAAGA IIBKAAGA", "YOUR SALES BALANCE")}</Text>
          <Text style={styles.walletCoin}>✦</Text>
        </View>
        {walletLoading ? <ActivityIndicator size="large" color="#FFFFFF" /> : (
          <>
            <Text style={styles.walletBalance}>{money(walletAvailableBalance, language)}</Text>
            <Text style={styles.walletHeroNote}>{payoutPhoneRequest?.status === 'verified' ? tr("Lambarka M-Pesa waa la xaqiijiyey. Lacagta kuu bannaan waad la bixi kartaa.", "Your M-Pesa number is verified. Your available balance is ready for withdrawal.") : payoutPhoneRequest?.status === 'pending' ? tr("Lambarka M-Pesa wuxuu sugayaa xaqiijinta maamulka. Weli lacag lama bixi karo.", "Your M-Pesa number is awaiting admin verification. Withdrawals are not available yet.") : tr("Marka hore kaydi lambarkaaga M-Pesa oo u dir maamulka si loo xaqiijiyo.", "First save your M-Pesa number and submit it for admin verification.")}</Text>
            <Text style={styles.walletUpdated}>{tr("La cusboonaysiiyey:", "Last updated:")} {sellerWallet?.updated_at ? new Date(sellerWallet.updated_at).toLocaleString() : '—'}</Text>
          </>
        )}
        <TouchableOpacity style={styles.walletRefreshButton} onPress={loadSellerWallet} disabled={walletLoading}>
          {walletLoading ? <ActivityIndicator size="small" color="#4D376B" /> : <Text style={styles.walletRefreshIcon}>↻</Text>}
          <Text style={styles.walletRefreshText}>{tr("Cusboonaysii wallet-ka", "Refresh wallet")}</Text>
        </TouchableOpacity>
      </View>

      <View style={{ flexDirection: 'row', gap: 10, marginBottom: 22 }}>
        <View style={{ flex: 1, backgroundColor: '#FFF7E8', borderRadius: 16, padding: 14, borderWidth: 1, borderColor: '#F1E2C5' }}>
          <Text style={{ color: '#805B20', fontSize: 11, fontWeight: '800' }}>{tr("Lacag sugaysa", "Pending withdrawal")}</Text>
          <Text style={{ color: '#5B4322', fontSize: 18, fontWeight: '900', marginTop: 6 }}>{money(walletPendingAmount, language)}</Text>
        </View>
        <View style={{ flex: 1, backgroundColor: '#F0F7F2', borderRadius: 16, padding: 14, borderWidth: 1, borderColor: '#D7E9DC' }}>
          <Text style={{ color: '#28633D', fontSize: 11, fontWeight: '800' }}>{tr("La bixiyey (codsiyada dhowaan)", "Paid (recent requests)")}</Text>
          <Text style={{ color: '#245638', fontSize: 18, fontWeight: '900', marginTop: 6 }}>{money(walletRecentPaidAmount, language)}</Text>
        </View>
      </View>

      <View style={styles.walletSection}>
        <View style={styles.walletSectionHeading}>
          <Text style={styles.walletSectionTitle}>{tr("Dhaqdhaqaaqa", "Activity")}</Text>
          <Text style={styles.walletSectionCaption}>{tr("Taariikhda lacagta", "Transaction history")}</Text>
        </View>
        {walletLoading ? <ActivityIndicator color="#4D376B" /> : sellerWalletTransactions.length === 0 ? (
          <View style={styles.walletEmptyCard}>
            <Text style={styles.walletEmptyIcon}>↗</Text>
            <Text style={styles.walletEmptyTitle}>{tr("Weli dhaqdhaqaaq ma jiro", "No activity yet")}</Text>
            <Text style={styles.walletMuted}>{tr("Marka iib la xaqiijiyo, halkan ayaad ka arki doontaa.", "Verified sales will appear here.")}</Text>
          </View>
        ) : sellerWalletTransactions.map(tx => (
          <View key={tx.id} style={styles.walletTransaction}>
            <View style={styles.walletTransactionIcon}><Text style={styles.walletTransactionIconText}>↗</Text></View>
            <View style={styles.walletTransactionInfo}>
              <Text style={styles.walletTransactionTitle}>{tx.transaction_type === "sale" || tx.transaction_type === "Iib" ? tr("Iib", "Sale") : tx.transaction_type || tr("Dhaqdhaqaaq", "Transaction")}</Text>
              <Text style={styles.walletMuted}>{(() => { const raw = String(tx.description || '').trim(); const normalized = raw.normalize('NFKC').toLocaleLowerCase(); const transactionType = String(tx.transaction_type || '').trim().toLocaleLowerCase(); const isSaleTransaction = ['sale', 'iib'].includes(transactionType) || ['lacagta iibka ee dalabka', 'lacagta iibka', 'sales payment', 'order sale payment'].includes(normalized); return isSaleTransaction ? tr("Lacagta iibka ee dalabka", "Sales payment") : raw || tr("Dhaqdhaqaaq", "Transaction"); })()}</Text>
              {tx.order_id ? <Text style={styles.walletMuted}>{tr("Dalab:", "Order:")} {String(tx.order_id).slice(0, 12)}</Text> : null}
              <Text style={styles.walletDate}>{tx.created_at ? new Date(tx.created_at).toLocaleString() : '—'}</Text>
            </View>
            <Text style={styles.walletTransactionAmount}>{money(Number(tx.amount || 0), language)}</Text>
          </View>
        ))}
      </View>

      <View style={styles.walletPayoutCard}>
        <Text style={styles.walletSectionTitle}>{tr("Codso lacag-bixin", "Request a payout")}</Text>
        <Text style={styles.walletMuted}>{tr("Maamulka IMSIYA ayaa hubinaya codsigaaga ka hor inta aan lacagta M-Pesa laguugu dirin.", "IMSIYA reviews your request before the money is sent to M-Pesa.")}</Text>
        <Text style={styles.walletFieldLabel}>{tr("Lacagta (KSh)", "Amount (KSh)")}</Text>
        <Text style={styles.walletMuted}>{tr("Ugu yaraan KSh 30. Lacagta codsiyada sugaya horay ayaa looga jaray Available Balance-ka.", "Minimum KSh 30. Pending requests are already deducted from your available balance.")}</Text>
        <TextInput style={[styles.input, styles.walletInput]} keyboardType="decimal-pad" placeholder={tr("Tusaale: 1,000", "Example: 1,000")} placeholderTextColor="#17121D" value={payoutAmount} onChangeText={setPayoutAmount} />
        <Text style={styles.walletFieldLabel}>{tr("Habka lacag-bixinta", "Payout method")}</Text>
        <View style={styles.walletMethodSelected}>
          <View style={styles.walletMethodIcon}><Text style={styles.walletMethodIconText}>P</Text></View>
          <View style={styles.walletMethodInfo}>
            <Text style={styles.walletMethodTitle}>M-Pesa</Text>
            <Text style={styles.walletMuted}>{tr("Lacagta waxaa laguugu diri doonaa lambarkaaga M-Pesa.", "Your payout will be sent to your M-Pesa number.")}</Text>
          </View>
          <Text style={styles.walletMethodCheck}>✓</Text>
        </View>
        <Text style={styles.walletFieldLabel}>{tr("Lambarkaaga M-Pesa", "Your M-Pesa phone number")}</Text>
        <TextInput style={[styles.input, styles.walletInput]} keyboardType="phone-pad" placeholder="07... ama 254..." value={payoutAccount} onChangeText={setPayoutAccount} editable={payoutPhoneRequest?.status !== 'verified'} />
        {payoutPhoneRequest?.status === 'verified' ? (
          <Text style={[styles.walletMuted, { color: '#167343', fontWeight: '800' }]}>{tr("✓ Lambarka waa la xaqiijiyey.", "✓ Phone number verified.")}</Text>
        ) : payoutPhoneRequest?.status === 'pending' ? (
          <Text style={[styles.walletMuted, { color: '#9A5A13', fontWeight: '800' }]}>{tr("Lambarkaagu wuxuu sugayaa xaqiijinta admin-ka.", "Your number is waiting for admin verification.")}</Text>
        ) : (
          <Text style={styles.walletMuted}>{tr("Geli lambarkaaga, kadib u dir admin-ka si loo xaqiijiyo.", "Enter your number and submit it for admin verification.")}</Text>
        )}
        {payoutPhoneRequest?.status !== 'verified' ? (
          <TouchableOpacity style={[styles.secondaryButton, { marginTop: 8 }]} onPress={saveSellerPayoutPhone} disabled={payoutSubmitting}>
            <Text style={styles.secondaryButtonText}>{payoutSubmitting ? tr("Waa la kaydinayaa...", "Saving...") : tr("Kaydi oo xaqiijin u dir", "Save number and request verification")}</Text>
          </TouchableOpacity>
        ) : null}
        <View style={styles.walletComingSoon}>
          <Text style={styles.walletComingTitle}>{tr("Lacag-bixin toos ah", "Automatic M-Pesa payout")}</Text>
          <Text style={styles.walletMuted}>{tr("Codsigaaga waxaa marka hore eegaya admin-ka IMSIYA. Marka la ansixiyo ayaa lacagta loo diraa M-Pesa.", "Your request is reviewed by IMSIYA admin first. Money is sent to M-Pesa only after approval.")}</Text>
        </View>
        <TouchableOpacity style={[styles.walletSubmitButton, payoutSubmitting && styles.disabledButton]} disabled={payoutSubmitting || walletLoading || payoutPhoneRequest?.status !== 'verified'} onPress={requestSellerPayout}>
          {payoutSubmitting ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.walletSubmitText}>{tr("Lacagta la bax", "Withdraw to M-Pesa")}</Text>}
        </TouchableOpacity>
      </View>

      <View style={styles.walletSection}>
        <Text style={styles.walletSectionTitle}>{tr("Codsiyadayda", "My Requests")}</Text>
        {payoutRequests.length === 0 ? (
          <View style={styles.walletEmptyCard}>
            <Text style={styles.walletEmptyIcon}>◷</Text>
            <Text style={styles.walletEmptyTitle}>{tr("Codsi lacag-bixin ma jiro", "No payout requests yet")}</Text>
            <Text style={styles.walletMuted}>{tr("Codsiyada aad gudbiso halkan ayay ka muuqan doonaan.", "Your submitted requests will appear here.")}</Text>
          </View>
        ) : payoutRequests.map(req => (
          <View key={req.id} style={styles.walletTransaction}>
            <View style={styles.walletTransactionInfo}>
              <Text style={styles.walletTransactionTitle}>{money(Number(req.amount || 0), language)} · M-Pesa</Text>
              <Text style={styles.walletMuted}>{tr("Xaalad:", "Status:")} {req.status === 'paid' ? tr("La bixiyey", "Paid") : req.status === 'rejected' ? tr("La diiday", "Rejected") : req.status === 'processing' ? tr("La shaqaynayo", "Processing") : tr("Sugaya", "Pending")}</Text>
              <Text style={styles.walletDate}>{req.created_at ? new Date(req.created_at).toLocaleString() : '—'}</Text>
              {req.payout_fee != null ? <Text style={styles.walletMuted}>{tr("Khidmadda Cyzora:", "Cyzora fee:")} {money(Number(req.payout_fee), language)}</Text> : null}

            </View>
            <Text style={styles.walletStatusDot}>●</Text>
          </View>
        ))}
      </View>
    </View>
    );
  };

  const renderSellerOrders = () => (
    <View>
      <Text style={styles.sectionTitle}>{tr("Dalabyada dukaankayga", "My Shop Orders")}</Text>
      <TouchableOpacity onPress={() => setScreen('shop')}><Text style={styles.refreshText}>{tr("← Ku noqo dukaanka", "← Back to Shop")}</Text></TouchableOpacity>
      <TouchableOpacity style={styles.refreshWideButton} onPress={loadMySellerOrders} disabled={sellerOrdersLoading}>
        {sellerOrdersLoading ? <ActivityIndicator size="small" color="#4D376B" /> : <Text style={styles.refreshIcon}>↻</Text>}
        <Text style={styles.refreshButtonText}>{tr("Cusboonaysii dalabyada", "Refresh orders")}</Text>
      </TouchableOpacity>
      {sellerOrdersLoading ? <ActivityIndicator size="large" color="#4D376B" /> : sellerOrders.length === 0 ? (
        <Text style={styles.emptyText}>{tr("Weli dalab alaabta dukaankaaga ah ma jiro.", "No shop product orders yet.")}</Text>
      ) : sellerOrders.map((item: any) => {
        const order = item.orders;
        const product = Array.isArray(item.products) ? item.products[0] : item.products;
        return (
          <View key={item.id} style={styles.shopStatusCard}>
            <Text style={styles.shopStatusTitle}>{product?.name || tr('Alaabta IMSIYA', 'IMSIYA Product')}</Text>
            {!!item.variant_details?.label && <Text style={styles.shopStatusText}>{tr('Nooca:', 'Variant:')} {item.variant_details.label}</Text>}
            <Text style={styles.shopStatusText}>{tr('Tirada:', 'Quantity:')} {item.quantity} · {tr('Qiimaha:', 'Price:')} {money(Number(item.unit_price || 0) * Number(item.quantity || 0), language)}</Text>
            <Text style={styles.shopStatusText}>{tr('Wadarta dalabka:', 'Order total:')} {order.currency || 'KES'} {Number(order.total_amount || 0).toLocaleString('en-KE')}</Text>
            <Text style={styles.shopStatusText}>{orderStatusLabel(order.status, order.payment_status, language)}</Text>
            {order.payment_status === 'paid' && order.status === 'pending' && <TouchableOpacity style={[styles.secondaryButton, { marginTop: 8 }]} onPress={() => updateOrderTrackingStatus(order.id, 'processing')}><Text style={styles.secondaryButtonText}>{tr('Bilow diyaarinta', 'Start preparing')}</Text></TouchableOpacity>}
            {order.payment_status === 'paid' && order.status === 'processing' && <TouchableOpacity style={[styles.secondaryButton, { marginTop: 8 }]} onPress={() => updateOrderTrackingStatus(order.id, 'shipped')}><Text style={styles.secondaryButtonText}>{tr('Alaabta waa la diray', 'Mark as shipped')}</Text></TouchableOpacity>}
            {order.status === 'shipped' && <Text style={styles.shopStatusText}>{tr('Sug in macmiilku xaqiijiyo inuu helay alaabta.', 'Waiting for the customer to confirm delivery.')}</Text>}
            <Text style={styles.shopStatusText}>{tr('Bixinta:', 'Payment:')} {String(order.payment_status || '—')}</Text>
            {String(order.payment_status || '').toLowerCase() === 'paid' ? <View style={{ backgroundColor: '#E8F7EF', borderRadius: 10, padding: 11, marginTop: 8 }}><Text style={{ color: '#176B3A', fontWeight: '900' }}>✓ {tr('Caddeynta lacag-bixinta', 'Payment receipt')}</Text><Text selectable style={{ color: '#176B3A', fontSize: 13, marginTop: 4 }}>{order.cyzora_mpesa_receipt || order.cyzora_reference || String(order.id).slice(0, 12)}</Text></View> : null}
            <Text style={styles.shopStatusText}>{tr('Habka:', 'Method:')} {order.payment_method || '—'}</Text>
            <Text style={styles.shopStatusText}>{tr('Gaarsiin:', 'Delivery:')} {order.delivery_full_name || '—'} · {order.delivery_phone || '—'}</Text>
            <Text style={styles.shopStatusText}>{[order.delivery_county, order.delivery_town, order.delivery_address].filter(Boolean).join(', ') || tr('Cinwaan lama hayo', 'No address')}</Text>
            {!!order.delivery_notes && <Text style={styles.shopStatusText}>{tr('Qoraal:', 'Notes:')} {order.delivery_notes}</Text>}
            <Text style={styles.shopStatusText}>{new Date(order.created_at).toLocaleString()}</Text>
            <Text style={styles.shopStatusText}>{tr('Dalab:', 'Order:')} {String(order.id).slice(0, 12)}</Text>
          </View>
        );
      })}
    </View>
  );

  const renderOrderHistory = () => (
    <View>
      <Text style={styles.sectionTitle}>{tr("Dalabyadayda", "My Orders")}</Text>
      <TouchableOpacity onPress={() => { LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut); setScreen('profile'); }}><Text style={styles.refreshText}>{tr('← Ku noqo Profile', '← Back to Profile')}</Text></TouchableOpacity>
      <TouchableOpacity style={styles.refreshWideButton} onPress={loadMyOrders} disabled={ordersLoading}>
        {ordersLoading ? <ActivityIndicator size="small" color="#4D376B" /> : <Text style={styles.refreshIcon}>↻</Text>}
        <Text style={styles.refreshButtonText}>{tr("Cusboonaysii dalabyada", "Refresh orders")}</Text>
      </TouchableOpacity>
      {ordersLoading ? <ActivityIndicator size="large" color="#4D376B" /> : myOrders.length === 0 ? <Text style={styles.emptyText}>{tr("Weli dalab kuma jiro akoonkaaga.", "You have no orders yet.")}</Text> : myOrders.map(order => (
        <View key={order.id} style={styles.shopStatusCard}>
          <Text style={styles.shopStatusTitle}>{order.currency || 'KES'} {Number(order.total_amount || 0).toLocaleString('en-KE')}</Text>
          <Text style={styles.shopStatusText}>{orderStatusLabel(order.status, order.payment_status, language)}</Text>
          <Text style={styles.shopStatusText}>{tr('Gaarsiin:', 'Delivery:')} {order.delivery_full_name || '—'} · {order.delivery_phone || '—'}</Text>
          <Text style={styles.shopStatusText}>{[order.delivery_county, order.delivery_town, order.delivery_address].filter(Boolean).join(', ') || tr('Cinwaan lama hayo', 'No address')}</Text>
          {!!order.delivery_notes && <Text style={styles.shopStatusText}>{tr('Qoraal gaarsiin:', 'Delivery notes:')} {order.delivery_notes}</Text>}
          <Text style={[styles.shopStatusText, { fontWeight: '700', marginTop: 10 }]}>{tr('Raadraaca dalabka', 'Order tracking')}</Text>
          {String(order.status || '').toLowerCase() === 'cancelled' || String(order.status || '').toLowerCase() === 'canceled' ? (
            <Text style={[styles.shopStatusText, { color: '#B42318', fontWeight: '700' }]}>{tr('Dalabkan waa la joojiyey.', 'This order was cancelled.')}</Text>
          ) : String(order.payment_status || '').toLowerCase() !== 'paid' ? (
            <Text style={styles.shopStatusText}>{tr('Raadraacu wuxuu bilaabmayaa marka lacagta la xaqiijiyo.', 'Tracking starts after payment is verified.')}</Text>
          ) : (
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', marginTop: 8, marginBottom: 8 }}>
              {[
                { key: 'pending', so: 'La helay', en: 'Received' },
                { key: 'processing', so: 'Diyaarin', en: 'Preparing' },
                { key: 'shipped', so: 'La diray', en: 'Shipped' },
                { key: 'delivered', so: 'La gaarsiiyey', en: 'Delivered' },
              ].map((step, index) => {
                const current = ['pending', 'processing', 'shipped', 'delivered'].indexOf(String(order.status || '').toLowerCase());
                const done = current >= index;
                return (
                  <View key={step.key} style={{ flex: 1, alignItems: 'center' }}>
                    <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: done ? '#4D376B' : '#E8E2ED', alignItems: 'center', justifyContent: 'center' }}>
                      <Text style={{ color: done ? '#FFFFFF' : '#756B80', fontSize: 11, fontWeight: '700' }}>{done ? '✓' : String(index + 1)}</Text>
                    </View>
                    <Text style={{ fontSize: 10, color: done ? '#4D376B' : '#756B80', textAlign: 'center', marginTop: 5, fontWeight: done ? '700' : '400' }}>{language === 'so' ? step.so : step.en}</Text>
                  </View>
                );
              })}
            </View>
          )}
          {String(order.payment_status || '').toLowerCase() === 'paid' && String(order.status || '').toLowerCase() === 'shipped' && <TouchableOpacity style={[styles.secondaryButton, { marginTop: 8 }]} onPress={() => updateOrderTrackingStatus(order.id, 'delivered')}><Text style={styles.secondaryButtonText}>{tr('Waxaan helay alaabta', 'I received my order')}</Text></TouchableOpacity>}
          <Text style={styles.shopStatusText}>{tr('Bixinta:', 'Payment:')} {String(order.payment_status || '—')}</Text>
          <Text style={styles.shopStatusText}>{tr('Habka:', 'Method:')} {order.payment_method || '—'}</Text>
          <Text style={styles.shopStatusText}>{new Date(order.created_at).toLocaleString()}</Text>
          <Text style={styles.shopStatusText}>{tr('Dalab:', 'Order:')} {String(order.id).slice(0, 12)}</Text>
        </View>
      ))}
    </View>
  );

  const renderRewards = () => (
    <View>
      <Text style={styles.sectionTitle}>{tr('IMSIYA Rewards', 'IMSIYA Rewards')}</Text>
      <TouchableOpacity onPress={() => setScreen('profile')}><Text style={styles.refreshText}>{tr('← Ku noqo Profile', '← Back to Profile')}</Text></TouchableOpacity>
      <View style={{ backgroundColor: '#3D2D52', borderRadius: 22, padding: 18, marginBottom: 22, borderWidth: 1, borderColor: '#D5A65B', elevation: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 7 }}>
          <Text style={{ color: '#D5A65B', fontSize: 11, fontWeight: '900', letterSpacing: 1.6 }}>🎁 IMSIYA REWARDS</Text>
          <TouchableOpacity onPress={loadMonthlyRewards} disabled={rewardsLoading}>
            {rewardsLoading ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 12 }}>↻ {tr('Cusboonaysii', 'Refresh')}</Text>}
          </TouchableOpacity>
        </View>
        <Text style={{ color: '#FFFFFF', fontSize: 22, fontWeight: '900', marginBottom: 5 }}>{tr('iibso, dadaal, hadiyad ku guuleyso!', 'Shop, shine & win a surprise gift!')}</Text>
        <Text style={{ color: '#E8DFF0', fontSize: 13, lineHeight: 19, marginBottom: 16 }}>{tr('Bil kasta waxaan abaalmarin siinnaa dukaanka ugu iibka fiican iyo macmiilka ugu wax iibsiga badan.', 'Every month, we reward the top-selling shop and the customer with the highest verified purchases.')}</Text>
        {(['shop', 'customer'] as const).map((kind) => {
          const rows = monthlyRewards.filter((item: any) => item.award_type === kind);
          return (
            <View key={kind} style={{ backgroundColor: '#FFFFFF', borderRadius: 15, padding: 13, marginBottom: kind === 'shop' ? 10 : 0 }}>
              <Text style={{ color: '#4D376B', fontSize: 14, fontWeight: '900', marginBottom: 8 }}>{kind === 'shop' ? '🏪 ' + tr('Dukaamada ugu firfircoon', 'Top active shops') : '🛍️ ' + tr('Macaamiisha ugu iibsiga badan', 'Top customers')}</Text>
              {rewardsLoading ? <ActivityIndicator color="#6B4AA0" /> : rows.length === 0 ? (
                <Text style={{ color: '#756B80', fontSize: 12, lineHeight: 18 }}>{tr('Weli ma jiraan iibsi la xaqiijiyey bishan. Tartanku wuxuu bilaabmayaa marka iibku dhaco.', 'No verified purchases yet this month. The leaderboard will appear as paid orders come in.')}</Text>
              ) : rows.map((entry: any) => (
                <View key={kind + '-' + entry.rank_position} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 6, borderBottomWidth: entry.rank_position === rows.length ? 0 : 1, borderBottomColor: '#EEE7F4' }}>
                  <Text style={{ color: '#D5A65B', fontWeight: '900', width: 28 }}>#{entry.rank_position}</Text>
                  <Text style={{ color: '#3D2D52', fontWeight: '800', flex: 1, fontSize: 13 }}>{entry.display_name}</Text>
                  <Text style={{ color: '#6B4AA0', fontWeight: '900', fontSize: 12 }}>{Number(entry.order_count || 0)} {tr('dalab', 'orders')}</Text>
                </View>
              ))}
            </View>
          );
        })}
        <Text style={{ color: '#E8DFF0', fontSize: 11, lineHeight: 16, marginTop: 12 }}>{tr('Iibsi lacagtiisa la xaqiijiyey oo keliya ayaa tartanka lagu daraa. Guuleystayaasha waxaa la hubiyaa ka hor inta aan hadiyadda la dirin.', 'Only verified paid orders count. Winners are checked before gifts are shipped.')}</Text>
      </View>
    </View>
  );

  const renderProfile = () => (
    <View>
      <TouchableOpacity
        style={[styles.profileAction, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderColor: '#D5A65B' }]}
        onPress={cycleThemeMode}
        accessibilityRole="button"
        accessibilityLabel={`Change appearance. Current theme: ${themeMode}`}
      >
        <Text style={styles.profileActionText}>{tr('Beddel muuqaalka', 'Change appearance')} · {themeMode === 'purple' ? 'Purple' : 'White'}</Text>
        <Text style={{ fontSize: 22, color: '#4D078C' }}>{themeMode === 'purple' ? '☼' : '☾'}</Text>
      </TouchableOpacity>
      {passwordRecoveryMode ? (
        <View style={styles.authPage}>
          <View style={styles.authBrand}>
            <Text style={styles.authBrandIcon}>🛍️</Text>
            <Text style={styles.authBrandName}>IMSIYA</Text>
            <Text style={styles.authBrandTagline}>{deliveryTr('Raadi. Iibso. Ku xirnow.', 'Discover. Shop. Connect.', 'Gundua. Nunua. Ungana.', 'اكتشف. تسوّق. تواصل.')}</Text>
          </View>
          <View style={styles.authCard}>
            <Text style={styles.authHeading}>{tr('Samee password cusub', 'Set a new password')}</Text>
            <Text style={styles.authDescription}>{tr('Dooro password cusub oo ammaan ah.', 'Choose a new secure password.')}</Text>
            {!!authMessage && <Text style={styles.authMessage}>{authMessage}</Text>}
            <View style={styles.authInputWrap}>
              <Text style={styles.authInputIcon}>🔒</Text>
              <TextInput style={styles.authInput} placeholder={tr('Password cusub', 'New password')} placeholderTextColor="#8A8193" value={password} onChangeText={setPassword} secureTextEntry={!showPassword} autoCapitalize="none" autoComplete="new-password" />
              <TouchableOpacity style={styles.authPasswordToggle} onPress={() => setShowPassword(current => !current)} accessibilityRole="button" accessibilityLabel={showPassword ? tr('Qari password-ka', 'Hide password') : tr('Muuji password-ka', 'Show password')}><Text style={styles.authPasswordToggleText}>{showPassword ? '🙈' : '👁️'}</Text></TouchableOpacity>
            </View>
            <TouchableOpacity style={[styles.authSubmit, authLoading && styles.disabledButton]} onPress={saveRecoveredPassword} disabled={authLoading}>
              {authLoading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>{tr('Kaydi password-ka cusub', 'Save new password')}</Text>}
            </TouchableOpacity>
          </View>
        </View>
      ) : !session ? (
        <View style={styles.authPage}>
          <View style={styles.authBrand}>
            <Text style={styles.authBrandIcon}>🛍️</Text>
            <Text style={styles.authBrandName}>IMSIYA</Text>
            <Text style={styles.authBrandTagline}>{deliveryTr('Raadi. Iibso. Ku xirnow.', 'Discover. Shop. Connect.', 'Gundua. Nunua. Ungana.', 'اكتشف. تسوّق. تواصل.')}</Text>
          </View>
          <View style={styles.authCard}>
            <View style={styles.authTabs}>
              <TouchableOpacity style={[styles.authTab, authMode === 'login' && styles.authTabActive]} onPress={() => setAuthMode('login')}>
                <Text style={[styles.authTabText, authMode === 'login' && styles.authTabTextActive]}>{tr("Gal", "Login")}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.authTab, authMode === 'signup' && styles.authTabActive]} onPress={() => setAuthMode('signup')}>
                <Text style={[styles.authTabText, authMode === 'signup' && styles.authTabTextActive]}>{tr("Isdiiwaangeli", "Register")}</Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.authHeading}>{authMode === 'signup' ? tr("Ku soo biir IMSIYA", "Create your account") : tr("Ku soo dhowow", "Welcome back")}</Text>
            <Text style={styles.authDescription}>{authMode === 'signup' ? deliveryTr('Samee akoon si aad u iibsato ama u iibiso badeecooyin kala duwan.', 'Create an account to buy and sell products across categories.', 'Fungua akaunti ili kununua au kuuza bidhaa za aina mbalimbali.', 'أنشئ حسابًا لشراء وبيع منتجات من فئات متنوعة.') : tr("Gal akoonkaaga si aad u sii wadato.", "Sign in to continue shopping.")}</Text>
            {!!authMessage && <Text style={styles.authMessage}>{authMessage}</Text>}
            {authMode === 'signup' && <View style={styles.authInputWrap}><Text style={styles.authInputIcon}>👤</Text><TextInput style={styles.authInput} placeholder={tr("Magacaaga oo buuxa", "Full name")} placeholderTextColor="#8A8193" value={fullName} onChangeText={setFullName} /></View>}
            <View style={styles.authInputWrap}><Text style={styles.authInputIcon}>✉</Text><TextInput style={styles.authInput} placeholder={tr("Email-kaaga", "Email address")} placeholderTextColor="#8A8193" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" /></View>
            <View style={styles.authInputWrap}><Text style={styles.authInputIcon}>🔒</Text><TextInput style={styles.authInput} placeholder={tr("Password", "Password")} placeholderTextColor="#8A8193" value={password} onChangeText={setPassword} secureTextEntry={!showPassword} autoCapitalize="none" autoComplete={authMode === "signup" ? "new-password" : "current-password"} /><TouchableOpacity style={styles.authPasswordToggle} onPress={() => setShowPassword(current => !current)} accessibilityRole="button" accessibilityLabel={showPassword ? tr("Qari password-ka", "Hide password") : tr("Muuji password-ka", "Show password")}><Text style={styles.authPasswordToggleText}>{showPassword ? "🙈" : "👁️"}</Text></TouchableOpacity></View>
            {authMode === 'login' && <TouchableOpacity style={styles.authForgot} onPress={async () => {
              const cleanEmail = email.trim().toLowerCase();
              setAuthMessage('');
              if (!cleanEmail) { setAuthMessage(tr("Marka hore geli email-kaaga.", "Enter your email address first.")); return; }
              if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) { setAuthMessage(tr("Email-ka aad gelisay sax ma aha. Hubi email-ka.", "The email address is invalid. Please check it.")); return; }
              setAuthLoading(true);
              try {
                const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, { redirectTo: Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.href.split('#')[0] : 'imsiya://' });
                if (error) throw error;
                setAuthMessage(tr("Haddii email-ku sax yahay, link dib-u-dejin ah ayaa laguugu soo diray.", "If the email is valid, a password reset link has been sent."));
              } catch (e: any) {
                setAuthMessage(e?.message || tr("Link-ga dib-u-dejinta lama diri karin. Mar kale isku day.", "The password reset link could not be sent. Please try again."));
              } finally {
                setAuthLoading(false);
              }
            }}>
              <Text style={styles.authForgotText}>{tr("Password ma illowday?", "Forgot Password?")}</Text>
            </TouchableOpacity>}
            <TouchableOpacity style={[styles.authSubmit, authLoading && styles.disabledButton]} onPress={signInOrSignUp} disabled={authLoading}>
              {authLoading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>{authMode === 'signup' ? tr("Samee akoon", "Register") : tr("Gal akoonka", "Login")}</Text>}
            </TouchableOpacity>
            <View style={styles.authOrRow}>
              <View style={styles.authOrLine} />
              <Text style={styles.authOrText}>OR</Text>
              <View style={styles.authOrLine} />
            </View>
            <TouchableOpacity style={[styles.googleAuthButton, authLoading && styles.disabledButton]} onPress={signInWithGoogle} disabled={authLoading} accessibilityRole="button">
              {authLoading ? <ActivityIndicator color="#4D376B" /> : <><View style={styles.googleLogoMark}><Text style={styles.googleLogo}>G</Text></View><Text style={styles.googleAuthText}>{authMode === 'signup' ? tr('Google ku samee akoon', 'Sign up with Google') : tr('Ku sii wad Google', 'Continue with Google')}</Text></>}
            </TouchableOpacity>
            <Text style={styles.authBottomText}>{authMode === 'signup' ? tr("Akoon ma leedahay?", "Already have an account?") : tr("Akoon ma lihid?", "Don't have an account?")} <Text style={styles.authBottomLink} onPress={() => setAuthMode(current => current === 'signup' ? 'login' : 'signup')}>{authMode === 'signup' ? tr("Gal", "Login") : tr("Isdiiwaangeli", "Sign Up")}</Text></Text>
          </View>
          <View style={{ marginTop: 16, paddingHorizontal: 4 }}>
            <Text style={styles.shopStatusText}>{tr('Fadlan gal ama isdiiwaangeli si aad u sii wadato.', 'Please sign in or sign up to continue.')}</Text>
          </View>
        </View>
      ) : (
        <>
          <View style={styles.hero}>
            <Text style={styles.heroTitle}>{tr("Akoonkayga", "My Account")}</Text>
            <Text style={styles.heroText}>{session.user.user_metadata?.full_name || fullName || tr('Macmiilka IMSIYA', 'IMSIYA Customer')}</Text>
          </View>
          <View style={styles.shopStatusCard}>
            <Text style={styles.shopStatusTitle}>{tr("Xogta akoonka", "Account Details")}</Text>
            <Text style={styles.shopStatusText}>{tr("Iimayl:", "Email:")} {session.user.email || '—'}</Text>
            <Text style={styles.shopStatusText}>{tr("Nooca akoonka: ", "Account type: ")}{myShop ? tr("Iibiye", "Seller") : profileRole === 'admin' || profileRole === 'super_admin' ? 'Admin' : tr("Macmiil", "Customer")}</Text>
            {sellerIdentityVerification?.verification_status === 'approved' ? <Text style={{ color: '#176B35', fontWeight: '900', marginTop: 5 }}>✓ {tr('Aqoonsiga iibiyaha waa la xaqiijiyey', 'Seller identity verified')}</Text> : null}
          </View>
          {isAdmin && <TouchableOpacity style={[styles.profileAction, { borderColor: '#D5A65B', backgroundColor: '#FFF8E9' }]} onPress={() => { setScreen('admin'); loadAdminData(); }}><Text style={[styles.profileActionText, { color: '#6B3B00' }]}>🛡️  {tr('Maamulka IMSIYA', 'IMSIYA Admin Dashboard')}</Text></TouchableOpacity>}
          <TouchableOpacity style={styles.profileAction} onPress={() => setLanguagePickerOpen(true)}><Text style={styles.profileActionText}>🌐  {tr('Luqadda', 'Language')}: {selectedLanguage[1]} {selectedLanguage[2]}</Text></TouchableOpacity>
          <TouchableOpacity style={styles.profileAction} onPress={() => setScreen('favorites')}><Text style={styles.profileActionText}>♥  {tr("Alaabta aan jeclahay", "My Favorites")} ({favoriteIds.length})</Text></TouchableOpacity>
          <TouchableOpacity style={styles.profileAction} onPress={() => setScreen('shop')}><Text style={styles.profileActionText}>🏪  {tr("Dukaankayga iyo iibiyaha", "My Shop and Seller Account")}</Text></TouchableOpacity>
          <TouchableOpacity style={[styles.profileAction, { borderColor: '#D8C8E8', backgroundColor: '#FBF8FF' }]} onPress={() => { setScreen('advertisements'); void loadMySellerProducts(); void loadSellerAdvertisementPayments(); }}><Text style={styles.profileActionText}>📣  {tr('Xayeysiisyada badeecadaha', 'Product Advertisements')}</Text></TouchableOpacity>
          {myShop?.active === true && <TouchableOpacity style={styles.profileAction} onPress={() => { setScreen('wallet'); void loadSellerWallet(); }}><Text style={styles.profileActionText}>💰  {tr("Wallet-kayga iibka", "Seller Wallet")}</Text></TouchableOpacity>}
          <TouchableOpacity style={styles.profileAction} onPress={() => { setScreen('orders'); loadMyOrders(); }}><Text style={styles.profileActionText}>📦  {tr("Dalabyadayda", "My Orders")}</Text></TouchableOpacity>
          <View style={[styles.shopStatusCard, { borderColor: '#6B4AA0', borderWidth: 1.5, marginTop: 12 }]}>
            <Text style={[styles.shopStatusTitle, { color: '#4D376B' }]}>🛡️ {tr('IMSIYA Customer Protection', 'IMSIYA Customer Protection')}</Text>
            <Text style={styles.shopStatusText}>{tr('Haddii aad lacag bixisay oo aadan alaabta helin, ama aad dhibaato kala kulantay dukaan, nala soo xiriir.', 'If you paid but did not receive your item, or have a problem with a shop, contact IMSIYA support.')}</Text>
            <Text style={[styles.shopStatusText, { fontWeight: '800', marginTop: 5 }]}>+254 111 870 966</Text>
            <TouchableOpacity style={[styles.profileAction, { backgroundColor: '#EAF7EE', borderColor: '#B7DFC3', marginTop: 10 }]} onPress={() => { void Linking.openURL('https://wa.me/254111870966?text=' + encodeURIComponent('Hello IMSIYA Support, I need help with an order.')); }}>
              <Text style={[styles.profileActionText, { color: '#176B35' }]}>WhatsApp IMSIYA Support</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.profileAction, { marginTop: 8 }]} onPress={() => { void Linking.openURL('tel:+254111870966'); }}>
              <Text style={styles.profileActionText}>☎ {tr('Wac IMSIYA', 'Call IMSIYA')}</Text>
            </TouchableOpacity>
          </View>
          <TouchableOpacity style={[styles.profileAction, { borderColor: '#D5A65B', backgroundColor: '#FFF8E9' }]} onPress={() => { setScreen('rewards'); loadMonthlyRewards(); }}><Text style={[styles.profileActionText, { color: '#6B3B00' }]}>🎁  {tr('IMSIYA Rewards — Abaalmarin bille ah', 'IMSIYA Rewards — Monthly Gifts')}  ✨</Text></TouchableOpacity>
          <TouchableOpacity style={styles.profileAction} onPress={() => { LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut); setScreen('cart'); }}><Text style={styles.profileActionText}>🛒  {tr("Cart-kayga", "My Cart")} ({cart.length})</Text></TouchableOpacity>
          <TouchableOpacity style={[styles.profileAction, { borderColor: '#F0C6C2', marginTop: 10 }]} onPress={requestAccountDeletion}><Text style={[styles.profileActionText, { color: '#B3261E' }]}>🗑️  {tr('Codso tirtirka akoonka', 'Request account deletion')}</Text></TouchableOpacity>
          <TouchableOpacity style={[styles.primaryButton, { marginTop: 18 }]} onPress={signOut}><Text style={styles.buttonText}>{tr("Ka bax akoonka", "Sign Out")}</Text></TouchableOpacity>
        </>
      )}
    </View>
  );

  const renderFavorites = () => {
    const favoriteProducts = products.filter(product => favoriteIds.includes(product.id));
    return (
      <View>
        <Text style={styles.sectionTitle}>{tr("Alaabta aan jeclahay", "My Favorites")}</Text>
        <TouchableOpacity onPress={() => setScreen('profile')}><Text style={styles.refreshText}>{tr('← Ku noqo Profile', '← Back to Profile')}</Text></TouchableOpacity>
        {favoriteProducts.length === 0 ? <Text style={styles.emptyText}>{tr('Weli ma aadan dooran alaab aad jeceshahay.', 'You have not added any favorites yet.')}</Text> : <View style={styles.productGrid}>{favoriteProducts.map(renderProduct)}</View>}
      </View>
    );
  };

  const loadProductReviews = async (productId: string) => {
    setProductReviewsLoading(true);
    try {
      const { data, error } = await supabase
        .from('product_reviews')
        .select('id, rating, comment, photo_urls, verified_purchase, created_at')
        .eq('product_id', productId)
        .order('created_at', { ascending: false })
        .limit(50);
      if (error) throw error;
      setProductReviews(data || []);
      setReviewCanSubmit(false);
      if (session?.user?.id) {
        const { data: eligible, error: eligibilityError } = await supabase
          .from('order_items')
          .select('id, orders!inner(customer_id, status, payment_status), products!inner(seller_id)')
          .eq('product_id', productId)
          .eq('orders.customer_id', session.user.id)
          .eq('orders.payment_status', 'paid')
          .eq('orders.status', 'delivered')
          .neq('products.seller_id', session.user.id)
          .limit(1)
          .maybeSingle();
        if (eligibilityError) throw eligibilityError;
        setReviewCanSubmit(!!eligible);
      }
    } catch (e: any) {
      console.log('Product reviews could not load:', e?.message || e);
      setProductReviews([]);
      setReviewCanSubmit(false);
    } finally {
      setProductReviewsLoading(false);
    }
  };

  useEffect(() => {
    if (screen === 'product' && selectedProduct?.id) {
      setReviewMessage('');
      void loadProductReviews(selectedProduct.id);
    }
  }, [selectedProduct?.id, screen, session?.user?.id]);

  const pickReviewPhoto = async () => {
    if (reviewImages.length >= 3) {
      Alert.alert('IMSIYA', deliveryTr('Waxaad feedback-ga ku dari kartaa ilaa 3 sawir.', 'You can add up to 3 review photos.', 'Unaweza kuongeza picha 3 za maoni.', 'يمكنك إضافة 3 صور للتقييم.'));
      return;
    }
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('IMSIYA', deliveryTr('Oggolow IMSIYA inay gasho sawirrada.', 'Allow IMSIYA to access your photos.', 'Ruhusu IMSIYA kufikia picha zako.', 'اسمح لـ IMSIYA بالوصول إلى صورك.'));
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [4, 3],
        quality: 0.8,
      });
      if (!result.canceled && result.assets?.[0]?.uri) {
        setReviewImages(current => current.length < 3
          ? [...current, { uri: result.assets[0].uri, mimeType: result.assets[0].mimeType || 'image/jpeg' }]
          : current);
      }
    } catch (e: any) {
      Alert.alert('IMSIYA', e?.message || deliveryTr('Sawirka lama dooran karin.', 'Could not select photo.', 'Picha haikuweza kuchaguliwa.', 'تعذر اختيار الصورة.'));
    }
  };

  const submitProductReview = async () => {
    if (!session?.user?.id || !selectedProduct?.id) {
      Alert.alert('IMSIYA', deliveryTr('Marka hore gal akoonkaaga.', 'Please sign in first.', 'Tafadhali ingia kwanza.', 'يرجى تسجيل الدخول أولاً.'));
      return;
    }
    if (!reviewCanSubmit) {
      Alert.alert('IMSIYA', deliveryTr('Waxaad qiimeyn kartaa marka dalabka lacagtiisa la bixiyo oo laguu keeno.', 'You can review after a paid order has been delivered.', 'Unaweza kutoa maoni baada ya agizo lililolipwa kuwasilishwa.', 'يمكنك التقييم بعد دفع الطلب وتسليمه إليك.'));
      return;
    }
    if (!reviewComment.trim() && reviewRating < 1) return;
    setReviewSubmitting(true);
    setReviewMessage('');
    try {
      const { data: eligible, error: eligibilityError } = await supabase
        .from('order_items')
        .select('id, orders!inner(customer_id, status, payment_status), products!inner(seller_id)')
        .eq('product_id', selectedProduct.id)
        .eq('orders.customer_id', session.user.id)
        .eq('orders.payment_status', 'paid')
        .eq('orders.status', 'delivered')
        .neq('products.seller_id', session.user.id)
        .limit(1)
        .maybeSingle();
      if (eligibilityError) throw eligibilityError;
      if (!eligible?.id) throw new Error(deliveryTr('Dalab la xaqiijiyey oo alaabtu ku jirto lama helin.', 'No eligible delivered purchase was found.', 'Hakuna agizo lililowasilishwa lililopatikana.', 'لم يتم العثور على طلب مؤهل تم تسليمه.'));

      const photoUrls: string[] = [];
      for (let index = 0; index < reviewImages.length; index++) {
        const photo = reviewImages[index];
        const response = await fetch(photo.uri);
        if (!response.ok) throw new Error('Could not read review photo.');
        const buffer = await response.arrayBuffer();
        const mimeType = String(photo.mimeType || 'image/jpeg').toLowerCase().split(';')[0];
        const extension = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : mimeType === 'image/jpeg' ? 'jpg' : '';
        if (!extension) throw new Error('Review photos must be JPG, PNG or WEBP.');
        if (!buffer.byteLength || buffer.byteLength > 5 * 1024 * 1024) throw new Error('Each review photo must be 5 MB or smaller.');
        const path = session.user.id + '/reviews/' + Date.now() + '-' + index + '-' + Math.random().toString(36).slice(2, 9) + '.' + extension;
        const { error: uploadError } = await supabase.storage.from('product-images').upload(path, buffer, {
          contentType: mimeType, cacheControl: '3600', upsert: false,
        });
        if (uploadError) throw uploadError;
        photoUrls.push(supabase.storage.from('product-images').getPublicUrl(path).data.publicUrl);
      }

      const { error } = await supabase.from('product_reviews').upsert({
        product_id: selectedProduct.id,
        buyer_id: session.user.id,
        order_item_id: eligible.id,
        rating: reviewRating,
        comment: reviewComment.trim(),
        photo_urls: photoUrls,
        verified_purchase: true,
      }, { onConflict: 'buyer_id,product_id' });
      if (error) throw error;
      setReviewMessage(deliveryTr('Waad ku mahadsan tahay! Qiimeyntaada waa la kaydiyey.', 'Thank you! Your review has been saved.', 'Asante! Maoni yako yamehifadhiwa.', 'شكراً لك! تم حفظ تقييمك.'));
      setReviewComment('');
      setReviewImages([]);
      await loadProductReviews(selectedProduct.id);
    } catch (e: any) {
      Alert.alert('IMSIYA', e?.message || deliveryTr('Feedback-ga lama kaydin karin.', 'Could not save your review.', 'Maoni hayakuweza kuhifadhiwa.', 'تعذر حفظ تقييمك.'));
    } finally {
      setReviewSubmitting(false);
    }
  };

  const renderProductDetails = () => {
    if (!selectedProduct) return <View><Text style={styles.emptyText}>{tr('Alaabta lama helin.', 'Product not found.')}</Text><TouchableOpacity onPress={() => { LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut); setScreen('home'); }}><Text style={styles.refreshText}>{tr('← Ku noqo Hoyga', '← Back to Home')}</Text></TouchableOpacity></View>;
    const selectedVariantForDetails = selectedProduct.product_variants?.find(v => v.id === selectedProductVariantId);
    const baseDetailImages = selectedProduct.image_urls?.length ? selectedProduct.image_urls : (selectedProduct.image_url ? [selectedProduct.image_url] : []);
    // When a seller assigns a photo to a variant, show only that variant's photo.
    // Fall back to the general product gallery only when no variant photo is assigned.
    const productDetailImages = selectedVariantForDetails?.image_url ? [selectedVariantForDetails.image_url] : baseDetailImages;
    return (
      <View>
        <TouchableOpacity onPress={() => setScreen('home')}><Text style={styles.refreshText}>{tr('← Ku noqo alaabta', '← Back to Products')}</Text></TouchableOpacity>
        {productDetailImages.length > 0 ? <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginVertical: 14 }}>{productDetailImages.map((uri, index) => <TouchableOpacity key={selectedProduct.id + '-image-' + index} activeOpacity={0.9} onPress={() => { setProductImageViewerIndex(index); setProductImageViewerOpen(true); }} accessibilityRole="button" accessibilityLabel={tr('Sawirka weyn ku fur', 'Open image full screen')}><Image source={{ uri }} style={{ width: 280, height: 240, borderRadius: 18, marginRight: 10, backgroundColor: '#F7F4FA' }} resizeMode="contain" /></TouchableOpacity>)}</ScrollView> : <View style={[styles.imagePlaceholder, { height: 220, marginVertical: 14 }]}><Text style={styles.placeholderText}>🛍️</Text></View>}
        <Text style={styles.sectionTitle}>{selectedProduct.name}</Text>
        <Text style={styles.productCategory}>{translateMarketplaceCategory(selectedProduct.category, language)}</Text>
        <Text style={[styles.productPrice, { fontSize: 22, marginVertical: 10 }]}>{money(Number(selectedProduct.product_variants?.find(v => v.id === selectedProductVariantId)?.price ?? selectedProduct.price), language)}</Text>
        {selectedProduct.original_price != null && selectedProduct.original_price > selectedProduct.price ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 }}><Text style={{ color: '#8A8292', fontSize: 14, textDecorationLine: 'line-through' }}>{money(selectedProduct.original_price, language)}</Text><Text style={{ color: '#16834A', fontSize: 13, fontWeight: '900' }}>-{Math.round((1 - selectedProduct.price / selectedProduct.original_price) * 100)}%</Text></View> : null}
        {!!selectedProduct.description?.trim() && <Text style={styles.shopStatusText}>{selectedProduct.description.trim()}</Text>}
        {!!selectedProduct.size_options?.length && !selectedProduct.product_variants?.some(variant => !!getVariantColorHex(variant.label)) && <Text style={styles.shopStatusText}>{deliveryTr('Cabbirrada la heli karo:', 'Available sizes:', 'Ukubwa unaopatikana:', 'المقاسات المتاحة:')} {selectedProduct.size_options.join(', ')}</Text>}
        {!!selectedProduct.product_variants?.length && (() => {
          const colorVariants = selectedProduct.product_variants.filter(variant => !!getVariantColorHex(variant.label));
          const selectedColorName = getVariantColorName(selectedVariantForDetails?.label || colorVariants.find(variant => Number(variant.stock) > 0)?.label || '');
          const variantsForColor = colorVariants.length
            ? colorVariants.filter(variant => getVariantColorName(variant.label).toLowerCase() === selectedColorName.toLowerCase())
            : selectedProduct.product_variants;
          const availableVariantsForColor = variantsForColor.filter(variant => Number(variant.stock) > 0);
          // A product with configured size options must show the size selector after
          // a color is chosen, even when older saved variant labels lack a slash.
          const hasColorDimension = colorVariants.some(variant => variant.label.includes('/')) || !!selectedProduct.size_options?.length;
          return (
            <View style={{ marginTop: 14, marginBottom: 8 }}>
              {colorVariants.length > 0 ? <>
                <Text style={styles.label}>{deliveryTr('Dooro midabka', 'Choose a color', 'Chagua rangi', 'اختر اللون')}</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginTop: 8, marginBottom: 12 }}>
                  {[...new Map(colorVariants.map(variant => [getVariantColorName(variant.label).toLowerCase(), variant])).values()].map(variant => {
                    const chosen = selectedColorName.toLowerCase() === getVariantColorName(variant.label).toLowerCase();
                    const unavailable = !colorVariants.some(item => getVariantColorName(item.label).toLowerCase() === getVariantColorName(variant.label).toLowerCase() && Number(item.stock) > 0);
                    const hex = getVariantColorHex(variant.label)!;
                    return <TouchableOpacity key={variant.id} disabled={unavailable} accessibilityRole="button" accessibilityLabel={getVariantColorName(variant.label)} accessibilityState={{ selected: chosen }} onPress={() => {
                      const chosenColorKey = getVariantColorName(variant.label).toLowerCase();
                      const matchingColorVariants = colorVariants.filter(item => getVariantColorName(item.label).toLowerCase() === chosenColorKey);
                      // Show only the tapped color's assigned photo; prefer an available size with a photo.
                      const next = matchingColorVariants.find(item => Number(item.stock) > 0 && !!item.image_url)
                        || matchingColorVariants.find(item => Number(item.stock) > 0)
                        || matchingColorVariants.find(item => !!item.image_url)
                        || variant;
                      setSelectedProductVariantId(next.id);
                    }} style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: hex, borderWidth: chosen ? 3 : 1, borderColor: chosen ? '#6B4AA0' : '#D8D0E0', alignItems: 'center', justifyContent: 'center', opacity: unavailable ? 0.35 : 1, elevation: chosen ? 2 : 0 }}>
                      {chosen ? <Text style={{ color: ['#FFFFFF','#F4D03F','#D8C3A5','#C0C0C0'].includes(hex) ? '#30283A' : '#FFFFFF', fontSize: 20, fontWeight: '900' }}>✓</Text> : null}
                    </TouchableOpacity>;
                  })}
                </View>
                <Text style={styles.myShopHint}>{deliveryTr('Midabka la doortay: ', 'Selected color: ', 'Rangi iliyochaguliwa: ', 'اللون المختار: ')}{selectedColorName}</Text>
              </> : null}
              {(hasColorDimension || colorVariants.length === 0) ? <>
                <Text style={styles.label}>{isShoesProductCategory(selectedProduct.category) ? deliveryTr('Dooro cabbirka kabaha', 'Choose shoe size', 'Chagua ukubwa wa kiatu', 'اختر مقاس الحذاء') : deliveryTr('Dooro cabbirka / nooca', 'Choose size / option', 'Chagua ukubwa / chaguo', 'اختر المقاس / الخيار')}</Text>
                <View style={styles.categoryChoices}>{variantsForColor.map(variant => {
                  const chosen = String(selectedProductVariantId) === String(variant.id);
                  const unavailable = Number(variant.stock) <= 0;
                  const optionLabel = colorVariants.length && variant.label.includes('/') ? variant.label.split('/').slice(1).join('/').trim() : variant.label;
                  return <Pressable key={String(variant.id)} disabled={unavailable} accessibilityRole="button" accessibilityState={{ selected: chosen, disabled: unavailable }} onPressIn={() => { if (!unavailable) setSelectedProductVariantId(String(variant.id)); }} onPress={() => { if (!unavailable) setSelectedProductVariantId(String(variant.id)); }} style={({ pressed }) => [styles.categoryButton, chosen && styles.categorySelected, unavailable && { opacity: 0.4 }, pressed && !unavailable && { opacity: 0.72, transform: [{ scale: 0.98 }] }]}>
                    <Text style={[styles.categoryText, chosen && styles.categorySelectedText]}>{optionLabel}{unavailable ? ` · ${tr('Waa dhammaatay', 'Out of stock')}` : ` · ${tr('Kaydka:', 'Stock:')} ${variant.stock}`}</Text>
                  </Pressable>;
                })}</View>
                {availableVariantsForColor.length === 0 ? <Text style={styles.shopStatusText}>{deliveryTr('Cabbirro lagama hayo midabkan.', 'No sizes are available in this color.', 'Hakuna ukubwa unaopatikana kwa rangi hii.', 'لا توجد مقاسات متاحة بهذا اللون.')}</Text> : null}
                {selectedVariantForDetails ? <Text style={styles.myShopHint}>{deliveryTr('Xulashadaada: ', 'Your selection: ', 'Chaguo lako: ', 'اختيارك: ')}{selectedVariantForDetails.label.split('/').join(' · ')}</Text> : null}
              </> : null}
            </View>
          );
        })()}
        {(() => { const v = selectedProduct.product_variants?.find(item => item.id === selectedProductVariantId); const available = v ? Number(v.stock) : selectedProduct.stock; return <Text style={styles.stockText}>{available > 0 ? `${tr('Kaydka:', 'Stock:')} ${available}` : tr('Waa dhammaatay', 'Out of stock')}</Text>; })()}
        {selectedShopContactLoading ? (
          <View style={[styles.secondaryButton, { marginTop: 12, marginBottom: 8 }]}>
            <ActivityIndicator size="small" color="#4D376B" />
            <Text style={styles.secondaryButtonText}>{deliveryTr('Waa la raadinayaa lambarka dukaanka...', 'Loading shop phone...', 'Inatafuta nambari ya duka...', 'جارٍ تحميل رقم المتجر...')}</Text>
          </View>
        ) : selectedShopContact ? (
          <TouchableOpacity style={[styles.secondaryButton, { marginTop: 12, marginBottom: 8, borderColor: '#B8DCC5', backgroundColor: '#F0FAF3' }]} onPress={() => Linking.openURL(`tel:${selectedShopContact.phone.replace(/[^0-9+]/g, '')}`)}>
            <Text style={[styles.secondaryButtonText, { color: '#176B3A' }]}>{deliveryTr('☎ Wac dukaanka', '☎ Call shop', '☎ Piga simu dukani', '☎ اتصل بالمتجر')}</Text>
            <Text style={{ color: '#176B3A', fontSize: 13, marginTop: 3 }}>{selectedShopContact.shop_name ? `${selectedShopContact.shop_name} · ` : ''}{selectedShopContact.phone}</Text>
          </TouchableOpacity>
        ) : (
          <View style={[styles.secondaryButton, { marginTop: 12, marginBottom: 8, borderColor: '#E4DCEC', backgroundColor: '#F7F4FA' }]}>
            <Text style={styles.secondaryButtonText}>{deliveryTr('☎ Wac dukaanka', '☎ Call shop', '☎ Piga simu dukani', '☎ اتصل بالمتجر')}</Text>
            <Text style={{ color: '#81778C', fontSize: 12, marginTop: 3, textAlign: 'center' }}>{deliveryTr('Dukaanku weli ma gelin lambarka telefoonka.', 'The shop has not added a phone number yet.', 'Duka bado haijaweka nambari ya simu.', 'لم يضف المتجر رقم هاتف بعد.')}</Text>
          </View>
        )}
        <TouchableOpacity style={[styles.primaryButton, ((selectedProduct.product_variants?.length ? (!selectedProductVariantId || Number(selectedProduct.product_variants.find(v => v.id === selectedProductVariantId)?.stock ?? 0) <= 0) : selectedProduct.stock <= 0)) && styles.disabledButton]} disabled={selectedProduct.product_variants?.length ? (!selectedProductVariantId || Number(selectedProduct.product_variants.find(v => v.id === selectedProductVariantId)?.stock ?? 0) <= 0) : selectedProduct.stock <= 0} onPress={() => addToCart(selectedProduct, selectedProduct.product_variants?.find(v => v.id === selectedProductVariantId))}>
          <Text style={styles.buttonText}>{tr("Ku dar cart-ka", "Add to cart")}</Text>
        </TouchableOpacity>
        <View style={{ marginTop: 24, paddingTop: 18, borderTopWidth: 1, borderTopColor: '#E8E0F0' }}>
          <Text style={styles.sectionTitle}>{deliveryTr('Qiimeynta iyo faallooyinka', 'Ratings & Reviews', 'Ukadiriaji na maoni', 'التقييمات والمراجعات')}</Text>
          {productReviews.length > 0 ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
              <Text style={{ color: '#D99A19', fontSize: 25, fontWeight: '900' }}>★ {((productReviews.reduce((sum, item) => sum + Number(item.rating || 0), 0) / productReviews.length)).toFixed(1)}</Text>
              <Text style={{ color: '#756B80', marginLeft: 9, fontSize: 13 }}>{productReviews.length} {deliveryTr('qiimeyn', 'reviews', 'maoni', 'مراجعة')}</Text>
            </View>
          ) : <Text style={styles.shopStatusText}>{deliveryTr('Weli qiimeyn lagama bixin alaabtan.', 'No reviews yet. Be the first to review.', 'Bado hakuna maoni. Kuwa wa kwanza.', 'لا توجد تقييمات بعد. كن أول من يقيّم.')}</Text>}
          {productReviewsLoading ? <ActivityIndicator color="#6B4AA0" /> : productReviews.map(review => (
            <View key={review.id} style={{ backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#EEE7F4', borderRadius: 15, padding: 13, marginBottom: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text style={{ color: '#D99A19', fontSize: 18, fontWeight: '900' }}>{'★'.repeat(Number(review.rating || 0))}{'☆'.repeat(5 - Number(review.rating || 0))}</Text>
                {review.verified_purchase ? <Text style={{ color: '#237347', fontSize: 11, fontWeight: '800' }}>✓ {deliveryTr('Iibsi la xaqiijiyey', 'Verified Purchase', 'Ununuzi umethibitishwa', 'شراء موثّق')}</Text> : null}
              </View>
              {!!review.comment && <Text style={{ color: '#3D3448', fontSize: 14, lineHeight: 20, marginTop: 7 }}>{review.comment}</Text>}
              {!!review.photo_urls?.length && <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 9 }}>{review.photo_urls.map((uri: string, index: number) => <Image key={review.id + '-photo-' + index} source={{ uri }} style={{ width: 104, height: 104, borderRadius: 10, marginRight: 8 }} resizeMode="cover" />)}</ScrollView>}
              <Text style={{ color: '#91889A', fontSize: 10, marginTop: 8 }}>{review.created_at ? new Date(review.created_at).toLocaleDateString() : ''}</Text>
            </View>
          ))}
          {reviewCanSubmit ? (
            <View style={{ backgroundColor: '#F7F3FB', borderRadius: 16, padding: 14, marginTop: 8 }}>
              <Text style={{ color: '#3D2D52', fontSize: 15, fontWeight: '900', marginBottom: 8 }}>{deliveryTr('Ka tag ra’yigaaga', 'Share your feedback', 'Toa maoni yako', 'شاركنا رأيك')}</Text>
              <Text style={{ color: '#756B80', fontSize: 12, marginBottom: 7 }}>{deliveryTr('Dooro xiddigaha:', 'Choose your rating:', 'Chagua ukadiriaji:', 'اختر تقييمك:')}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
                {[1,2,3,4,5].map(star => <TouchableOpacity key={star} onPress={() => setReviewRating(star)} accessibilityRole="button" accessibilityLabel={String(star) + ' stars'} style={{ paddingHorizontal: 5, paddingVertical: 4 }}><Text style={{ color: star <= reviewRating ? '#E5A323' : '#CFC7D8', fontSize: 31 }}>★</Text></TouchableOpacity>)}
              </View>
              <TextInput value={reviewComment} onChangeText={setReviewComment} multiline maxLength={2000} placeholder={deliveryTr('Qor faallo ku saabsan alaabta...', 'Write a review about this product...', 'Andika maoni kuhusu bidhaa hii...', 'اكتب مراجعتك عن هذا المنتج...')} placeholderTextColor="#8A8292" style={[styles.input, { minHeight: 92, textAlignVertical: 'top' }]} />
              <TouchableOpacity onPress={pickReviewPhoto} style={[styles.secondaryButton, { marginBottom: 8 }]}>
                <Text style={styles.secondaryButtonText}>＋ {deliveryTr('Ku dar sawir (ikhtiyaari)', 'Add photo (optional)', 'Ongeza picha (si lazima)', 'أضف صورة (اختياري)')} · {reviewImages.length}/3</Text>
              </TouchableOpacity>
              {!!reviewImages.length && <ScrollView horizontal style={{ marginBottom: 8 }}>{reviewImages.map((photo, index) => <View key={photo.uri} style={{ marginRight: 8 }}><Image source={{ uri: photo.uri }} style={{ width: 76, height: 76, borderRadius: 9 }} /><TouchableOpacity onPress={() => setReviewImages(current => current.filter((_, i) => i !== index))}><Text style={{ color: '#A12D36', fontSize: 11, marginTop: 3 }}>{deliveryTr('Ka saar', 'Remove', 'Ondoa', 'إزالة')}</Text></TouchableOpacity></View>)}</ScrollView>}
              <TouchableOpacity disabled={reviewSubmitting} onPress={submitProductReview} style={[styles.primaryButton, reviewSubmitting && styles.disabledButton]}>
                {reviewSubmitting ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.buttonText}>{deliveryTr('Dir qiimeynta', 'Submit review', 'Tuma maoni', 'إرسال التقييم')}</Text>}
              </TouchableOpacity>
              {!!reviewMessage && <Text style={{ color: '#237347', fontSize: 12, marginTop: 5 }}>{reviewMessage}</Text>}
            </View>
          ) : session?.user?.id ? (
            <Text style={{ color: '#756B80', fontSize: 12, lineHeight: 18, marginTop: 8 }}>{deliveryTr('Qiimeyn waxaad bixin kartaa marka dalabkaaga la bixiyo oo laguugu keeno.', 'Reviews are available after your paid order is delivered.', 'Unaweza kutoa maoni baada ya agizo lako kulipwa na kuwasilishwa.', 'يمكنك التقييم بعد دفع طلبك وتسليمه إليك.')}</Text>
          ) : (
            <Text style={{ color: '#756B80', fontSize: 12, marginTop: 8 }}>{deliveryTr('Gal akoonkaaga oo iibso alaabta si aad u qiimeyso.', 'Sign in and purchase this product to leave a review.', 'Ingia na ununue bidhaa ili kutoa maoni.', 'سجّل الدخول واشترِ المنتج لتتمكن من تقييمه.')}</Text>
          )}
        </View>
      </View>
    );
  };

  const renderCart = () => (
    <View>
      <Text style={styles.sectionTitle}>{tr("Cart-kaaga", "Your Cart")}</Text>

      {cart.length === 0 ? (
        <Text style={styles.emptyText}>{tr("Cart-kaagu waa madhan yahay.", "Your cart is empty.")}</Text>
      ) : (
        <>
          {cart.map(item => {
            const selectedVariantImage = item.product_variants?.find(variant => variant.id === item.variant_id)?.image_url;
            const cartImage = selectedVariantImage || item.image_urls?.[0] || item.image_url;
            return (
            <View key={item.cartLineId || item.id} style={styles.cartItem}>
              <View style={styles.cartProductImageWrap}>
                {cartImage ? <Image source={{ uri: cartImage }} style={styles.cartProductImage} resizeMode="cover" /> : <View style={styles.cartProductImagePlaceholder}><Text style={{ fontSize: 25 }}>📦</Text></View>}
              </View>
              <View style={styles.cartInfo}>
                <Text style={styles.productName} numberOfLines={2}>{item.name}</Text>
                {!!item.shop_name && <Text style={styles.cartShopName} numberOfLines={1}>{item.shop_name}</Text>}
                {!!item.variant_label && <Text style={styles.shopStatusText}>{tr('Nooca:', 'Variant:')} {item.variant_label}</Text>}
                <Text style={[styles.productPrice, { color: '#16834A', fontWeight: '900' }]}>
                  {money(item.price * item.quantity, language)}
                </Text>
                {item.original_price != null && item.original_price > item.price ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginTop: 3 }}>
                    <Text style={{ color: '#8A8292', fontSize: 12, textDecorationLine: 'line-through' }}>
                      {money(item.original_price * item.quantity, language)}
                    </Text>
                    <Text style={{ color: '#16834A', fontSize: 11, fontWeight: '800' }}>
                      -{Math.round((1 - item.price / item.original_price) * 100)}%
                    </Text>
                  </View>
                ) : null}
              </View>

              <View style={styles.quantityControls}>
                <TouchableOpacity
                  style={styles.quantityButton}
                  onPress={() => changeQuantity(item.cartLineId || item.id, -1)}
                >
                  <Text style={styles.quantityButtonText}>−</Text>
                </TouchableOpacity>

                <Text style={styles.quantityText}>{item.quantity}</Text>

                <TouchableOpacity
                  style={styles.quantityButton}
                  onPress={() => {
                    if (item.quantity >= item.stock) {
                      Alert.alert('IMSIYA', tr('Kaydka intaas kuma filna.', 'Not enough stock available.'));
                      return;
                    }
                    changeQuantity(item.cartLineId || item.id, 1);
                  }}
                >
                  <Text style={styles.quantityButtonText}>+</Text>
                </TouchableOpacity>
              </View>
            </View>
          );})}

          {cart.some(item => item.original_price != null && item.original_price > item.price) ? (
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8, marginBottom: 4 }}>
              <Text style={{ color: '#16834A', fontSize: 13, fontWeight: '800' }}>{deliveryTr('Lacagta aad kaydsatay', 'You save', 'Umeokoa', 'المبلغ الذي وفرته')}</Text>
              <Text style={{ color: '#16834A', fontSize: 13, fontWeight: '900' }}>
                {money(cart.reduce((sum, item) => sum + (item.original_price != null && item.original_price > item.price ? (item.original_price - item.price) * item.quantity : 0), 0), language)}
              </Text>
            </View>
          ) : null}
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>{tr("Wadarta", "Total")}</Text>
            <Text style={styles.totalAmount}>{money(cartTotal, language)}</Text>
          </View>

          <View style={styles.checkoutPaymentCard}>
            <Text style={styles.checkoutSectionTitle}>{deliveryTr('Faahfaahinta gaarsiinta', 'Delivery Details', 'Maelezo ya uwasilishaji', 'تفاصيل التوصيل')}</Text>
            <Text style={{ color: '#4D2378', fontSize: 13, fontWeight: '700', marginBottom: 12 }}>{deliveryTr('Fadlan buuxi meelahan si dalabka laguugu keeno.', 'Fill in these details so your order can be delivered to you.', 'Jaza sehemu hizi ili agizo lako lifikishwe kwako.', 'يرجى ملء هذه الحقول حتى يتم توصيل طلبك إليك.')}</Text>
            <Text style={{ color: '#30283A', fontSize: 14, fontWeight: '800', marginBottom: 5 }}>{deliveryTr('1. Magaca qofka qaadanaya', '1. Recipient full name', '1. Jina kamili la mpokeaji', '1. الاسم الكامل للمستلم')}</Text>
            <Text style={{ color: '#746B7D', fontSize: 12, marginBottom: 7 }}>{deliveryTr('Qor magacaaga oo buuxa.', 'Enter the full name of the person receiving the order.', 'Andika jina kamili la mtu atakayepokea agizo.', 'اكتب الاسم الكامل للشخص الذي سيستلم الطلب.')}</Text>
            <TextInput style={styles.input} value={deliveryName} onChangeText={setDeliveryName} placeholder={deliveryTr('Tusaale: John Smith', 'Example: John Smith', 'Mfano: John Smith', 'مثال: جون سميث')} placeholderTextColor="#8A8292" autoCapitalize="words" />
            <Text style={{ color: '#30283A', fontSize: 14, fontWeight: '800', marginBottom: 5 }}>{deliveryTr('2. Lambarka telefoonka', '2. Phone number', '2. Nambari ya simu', '2. رقم الهاتف')}</Text>
            <Text style={{ color: '#746B7D', fontSize: 12, marginBottom: 7 }}>{deliveryTr('Geli lambarka lagaa heli karo, oo leh country code.', 'Enter a reachable number with country code.', 'Weka nambari unayopatikana, pamoja na msimbo wa nchi.', 'أدخل رقم هاتف يمكن الوصول إليك من خلاله مع رمز الدولة.')}</Text>
            <TextInput style={styles.input} value={deliveryPhone} onChangeText={setDeliveryPhone} placeholder="+254 7XX XXX XXX" placeholderTextColor="#8A8292" keyboardType="phone-pad" />
            <Text style={{ color: '#30283A', fontSize: 14, fontWeight: '800', marginBottom: 5 }}>{deliveryTr('3. County-ga', '3. County', '3. Kaunti', '3. المقاطعة')}</Text>
            <Text style={{ color: '#746B7D', fontSize: 12, marginBottom: 7 }}>{deliveryTr('Qor magaca county-ga aad joogto.', 'Enter the county where you want the order delivered.', 'Andika kaunti ambako ungependa agizo lifikishwe.', 'اكتب اسم المقاطعة التي تريد توصيل الطلب إليها.')}</Text>
            <TextInput style={styles.input} value={deliveryCounty} onChangeText={setDeliveryCounty} placeholder={deliveryTr('Tusaale: Kiambu', 'Example: Kiambu', 'Mfano: Kiambu', 'مثال: كيامبو')} placeholderTextColor="#8A8292" autoCapitalize="words" />
            <Text style={{ color: '#30283A', fontSize: 14, fontWeight: '800', marginBottom: 5 }}>{deliveryTr('4. Magaalada ama deegaanka', '4. Town or area', '4. Mji au eneo', '4. المدينة أو المنطقة')}</Text>
            <Text style={{ color: '#746B7D', fontSize: 12, marginBottom: 7 }}>{deliveryTr('Qor magaalada ama xaafadda aad degan tahay.', 'Enter your town, estate or neighbourhood.', 'Andika mji, estate au mtaa unapoishi.', 'اكتب اسم المدينة أو الحي الذي تسكن فيه.')}</Text>
            <TextInput style={styles.input} value={deliveryTown} onChangeText={setDeliveryTown} placeholder={deliveryTr('Tusaale: Thika', 'Example: Thika', 'Mfano: Thika', 'مثال: ثيكا')} placeholderTextColor="#8A8292" autoCapitalize="words" />
            <Text style={{ color: '#30283A', fontSize: 14, fontWeight: '800', marginBottom: 5 }}>{deliveryTr('5. Cinwaanka iyo meel lagu garto', '5. Street address and landmark', '5. Anwani ya mtaa na alama ya karibu', '5. عنوان الشارع وأقرب معلم')}</Text>
            <Text style={{ color: '#746B7D', fontSize: 12, marginBottom: 7 }}>{deliveryTr('Sheeg waddada, xaafadda, dhismaha ama meel kuu dhow oo la yaqaan.', 'Describe your street, estate, building or a nearby well-known place.', 'Eleza mtaa, estate, jengo au sehemu maarufu iliyo karibu.', 'اذكر الشارع أو الحي أو المبنى أو معلماً معروفاً قريباً منك.')}</Text>
            <TextInput style={styles.input} value={deliveryAddress} onChangeText={setDeliveryAddress} placeholder={deliveryTr('Tusaale: Makongeni, agagaarka suuqa', 'Example: Makongeni, near the market', 'Mfano: Makongeni, karibu na soko', 'مثال: ماكونغيني، بالقرب من السوق')} placeholderTextColor="#8A8292" multiline />
            <Text style={{ color: '#30283A', fontSize: 14, fontWeight: '800', marginBottom: 5 }}>{deliveryTr('6. Faahfaahin kale (ikhtiyaari)', '6. Extra delivery notes (optional)', '6. Maelezo mengine (si lazima)', '6. ملاحظات إضافية (اختياري)')}</Text>
            <Text style={{ color: '#746B7D', fontSize: 12, marginBottom: 7 }}>{deliveryTr('Ku dar tilmaamo dheeraad ah haddii loo baahdo.', 'Add any extra instructions for the delivery person, if needed.', 'Ongeza maagizo mengine kwa mtu wa kuleta bidhaa ikiwa inahitajika.', 'أضف تعليمات إضافية لمندوب التوصيل إذا لزم الأمر.')}</Text>
            <TextInput style={styles.input} value={deliveryNotes} onChangeText={setDeliveryNotes} placeholder={deliveryTr('Tusaale: I soo wac markaad timaaddo.', 'Example: Call me when you arrive.', 'Mfano: Nipigie simu ukifika.', 'مثال: اتصل بي عند وصولك.')} placeholderTextColor="#8A8292" multiline />
          </View>


          <View style={styles.checkoutPaymentCard}>
            <Text style={styles.checkoutSectionTitle}>{tr("Habka lacag-bixinta", "Payment Method")}</Text>
            <TouchableOpacity onPress={() => setCheckoutMethod('cyzora')} style={[styles.checkoutMpesaRow, { borderColor: checkoutMethod === 'cyzora' ? '#6B4AA0' : '#E9E2F1', marginBottom: 9 }]}>
              <View style={[styles.checkoutMpesaMark, { backgroundColor: '#E8F7EF' }]}><Text style={{ color: '#16834A', fontWeight: '900', fontSize: 13 }}>M-P</Text></View>
              <View style={styles.checkoutMpesaInfo}>
                <Text style={styles.checkoutMpesaTitle}>M-Pesa · Cyzora</Text>
                <Text style={styles.checkoutMpesaSubtitle}>{tr("Ku bixi telefoonkaaga M-Pesa", "Pay with your M-Pesa phone")}</Text>
              </View>
              {checkoutMethod === 'cyzora' ? <Text style={styles.checkoutSelected}>✓</Text> : null}
            </TouchableOpacity>

            <View style={styles.checkoutSecurityNote}>
              <Text style={styles.checkoutShield}>✓</Text>
              <Text style={styles.checkoutSecurityText}>{tr("Lacagta waxaa la xaqiijinayaa ka hor inta aan dalabka la diyaarin.", "Payment is verified before the order is prepared.")}</Text>
            </View>
          </View>
          <TouchableOpacity
            style={[styles.checkoutMpesaButton, checkoutLoading && styles.disabledButton]}
            onPress={checkoutCart}
            disabled={checkoutLoading}
          >
            {checkoutLoading ? <ActivityIndicator color="#fff" /> : (
              <View style={styles.checkoutMpesaButtonContent}>
                <Text style={styles.checkoutButtonP}>{checkoutMethod === 'cyzora' ? 'M' : 'P'}</Text>
                <Text style={styles.checkoutMpesaButtonText}>{tr('Ku bixi M-Pesa hadda', 'Pay now with M-Pesa')}</Text>
              </View>
            )}
          </TouchableOpacity>

          {checkoutMessage ? (
            <Text accessibilityRole="alert" style={{ marginTop: 12, padding: 12, borderRadius: 10, backgroundColor: checkoutMessageType === 'error' ? '#FDECEC' : checkoutMessageType === 'success' ? '#E8F7EF' : '#F2EDF8', color: checkoutMessageType === 'error' ? '#A32020' : checkoutMessageType === 'success' ? '#176B3A' : '#4D376B', fontSize: 13, lineHeight: 19 }}>
              {checkoutMessage}
            </Text>
          ) : null}

          <TouchableOpacity
            style={styles.secondaryButton}
            onPress={() => setCart([])}
          >
            <Text style={styles.secondaryButtonText}>{tr("Nadiifi cart-ka", "Clear cart")}</Text>
          </TouchableOpacity>
        </>
      )}
    </View>
  );

  const renderAdmin = () => (
    <View>
      <View style={styles.hero}>
        <Text style={styles.heroTitle}>{tr("Maamulka IMSIYA", "IMSIYA Admin")}</Text>
        <Text style={styles.heroText}>Super Admin Dashboard · {session?.user?.email}</Text>
      </View>
      <View style={[styles.shopStatusCard, { marginBottom: 16, borderColor: '#D8C8E8', borderWidth: 1 }]}>
        <Text style={styles.shopStatusTitle}>{tr('Dakhliga IMSIYA — Subscription', 'IMSIYA Subscription Revenue')}</Text>
        {adminRevenueError ? (
          <Text style={[styles.shopStatusText, { color: '#B42318' }]}>{adminRevenueError}</Text>
        ) : adminSubscriptionRevenue ? (
          <>
            <Text style={[styles.shopStatusTitle, { fontSize: 26, color: '#4D2378', marginTop: 6 }]}>$ {Number(adminSubscriptionRevenue.subscription_revenue_usd || 0).toFixed(2)} USD</Text>
            <Text style={styles.shopStatusText}>{tr('Dakhliga subscriptions la bixiyey', 'Paid subscription revenue')}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
              <View style={{ flexGrow: 1, flexBasis: '42%', backgroundColor: '#F7F1FC', padding: 10, borderRadius: 12 }}>
                <Text style={styles.shopStatusText}>{tr('Dukaamo lacag bixiyey', 'Paid subscriptions')}</Text>
                <Text style={styles.shopStatusTitle}>{adminSubscriptionRevenue.paid_subscription_count || 0}</Text>
              </View>
              <View style={{ flexGrow: 1, flexBasis: '42%', backgroundColor: '#F7F1FC', padding: 10, borderRadius: 12 }}>
                <Text style={styles.shopStatusText}>{tr('Sugaya', 'Pending')}</Text>
                <Text style={styles.shopStatusTitle}>{adminSubscriptionRevenue.pending_subscription_count || 0}</Text>
              </View>
              <View style={{ flexGrow: 1, flexBasis: '42%', backgroundColor: '#F7F1FC', padding: 10, borderRadius: 12 }}>
                <Text style={styles.shopStatusText}>{tr('Dukaamo firfircoon', 'Active paid shops')}</Text>
                <Text style={styles.shopStatusTitle}>{adminSubscriptionRevenue.active_paid_shop_count || 0}</Text>
              </View>

            </View>

            <Text style={[styles.shopStatusText, { fontSize: 11 }]}>{tr('Dakhliga kore wuxuu ku jiraa diiwaan gaar ah oo IMSIYA leedahay. Lacagta Cyzora wali waxay ku wada jiri kartaa hal merchant wallet; lama muujinayo inay diyaar u tahay withdraw ilaa kala-soocidda lacagta iyo oggolaanshaha Cyzora la xaqiijiyo.', 'The revenue above is recorded in IMSIYA’s separate ledger. Cyzora may still hold subscriptions and product sales in one merchant wallet; no amount is marked withdrawable until fund segregation and Cyzora approval are confirmed.')}</Text>
          </>
        ) : (
          <Text style={styles.shopStatusText}>{tr('Xogta dakhliga weli lama soo rarin.', 'Revenue data has not loaded yet.')}</Text>
        )}
        <TouchableOpacity style={[styles.secondaryButton, { marginTop: 10 }]} onPress={loadAdminData} disabled={adminLoading}>
          <Text style={styles.secondaryButtonText}>{adminLoading ? tr('Waa la cusboonaysiinayaa...', 'Refreshing...') : tr('Cusboonaysii dakhliga', 'Refresh revenue')}</Text>
        </TouchableOpacity>
      </View>
      <View style={[styles.shopStatusCard, { borderColor: '#D8C8E8', borderWidth: 1, marginBottom: 18 }]}>
        <Text style={styles.sectionTitle}>{tr('Xayeysiiska IMSIYA', 'IMSIYA Advertisements')}</Text>
        <Text style={styles.shopStatusText}>{tr('Ugu badnaan 5 dukaan oo kala duwan. Mid kasta 2 daqiiqo ayuu muuqanayaa. Lacagta Cyzora marka la xaqiijiyo, maamulka ayaa daabacaya.', 'Maximum 5 different shops. Each ad displays for 2 minutes. Admin publishes after Cyzora verifies payment.')}</Text>
        <Text style={[styles.shopStatusTitle, { marginTop: 10 }]}>{tr('Codsiyada xayeysiiska ee lacagta la xaqiijiyey', 'Paid advertisement requests')} ({adminAdPaymentRequests.filter(p => p.status === 'paid').length})</Text>
        {adminAdPaymentRequests.filter(p => p.status === 'paid').map(payment => {
          const product = adminAdProducts.find(item => item.id === payment.product_id);
          return <View key={'paid-ad-'+payment.id} style={{ borderTopWidth: 1, borderTopColor: '#EEE7F4', paddingTop: 10, marginTop: 8 }}>
            <Text style={styles.shopStatusTitle}>{product?.name || 'IMSIYA product'} · ${Number(payment.amount_usd).toFixed(2)}</Text>
            <Text style={styles.shopStatusText}>{payment.duration_days} {tr('maalmood','days')} · KES {Number(payment.amount_kes).toLocaleString('en-KE')} · {payment.phone} · {payment.mpesa_receipt || 'M-Pesa verified'}</Text>
            <TouchableOpacity style={[styles.primaryButton, { marginTop: 7 }]} onPress={() => publishPaidAdvertisement(payment)} disabled={adSaving}>{adSaving ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>{tr('Ansixi oo daabac xayeysiiska', 'Approve and publish this paid ad')}</Text>}</TouchableOpacity>
          </View>;
        })}
        <Text style={[styles.shopStatusTitle, { marginTop: 10 }]}>{tr('Boosaska firfircoon', 'Active slots')}: {adminAdvertisements.filter(ad => new Date(ad.ends_at) > new Date()).length}/5</Text>

        {adminAdvertisements.map(ad => {
          const product = adminAdProducts.find(item => item.id === ad.product_id);
          const expired = new Date(ad.ends_at) <= new Date();
          return <View key={ad.id} style={{ borderTopWidth: 1, borderTopColor: '#EEE7F4', paddingTop: 10, marginTop: 10 }}>
            <Text style={styles.shopStatusTitle}>{product?.name || 'IMSIYA product'} · ${Number(ad.amount_usd || 0).toFixed(2)}</Text>
            <Text style={styles.shopStatusText}>{ad.duration_days} {tr('maalmood', 'days')} · {tr('Dhamaad:', 'Ends:')} {new Date(ad.ends_at).toLocaleString()} · {expired ? tr('Waqtigu wuu dhammaaday', 'Expired') : tr('Firfircoon', 'Active')}</Text>
            {!expired && <TouchableOpacity style={[styles.secondaryButton, { marginTop: 6 }]} onPress={() => deactivateAdvertisement(ad.id)}><Text style={styles.secondaryButtonText}>{tr('Jooji xayeysiiska', 'Stop advertisement')}</Text></TouchableOpacity>}
          </View>;
        })}
      </View>
      <Text style={styles.sectionTitle}>{tr("Dalabyada macaamiisha", "Customer Orders")}</Text>
      {adminOrders.length === 0 ? <Text style={styles.emptyText}>{tr('Weli dalab ma jiro.', 'No orders yet.')}</Text> : adminOrders.map(order => (
        <View key={order.id} style={styles.shopStatusCard}>
          <Text style={styles.shopStatusTitle}>{order.currency || 'KES'} {Number(order.total_amount || 0).toLocaleString('en-KE')}</Text>
          <Text style={styles.shopStatusText}>{tr('Xaalad:', 'Status:')} {orderStatusLabel(order.status, order.payment_status, language)} · {tr('Bixin:', 'Payment:')} {order.payment_status}</Text>
          <Text style={styles.shopStatusText}>{tr('Habka:', 'Method:')} {order.payment_method || tr('Lama cayimin', 'Not specified')}</Text>
          <View>
            <Text style={styles.shopStatusText}>{tr('Qofka qaadanaya:', 'Recipient:')} {order.delivery_full_name || '—'} · {order.delivery_phone || '—'}</Text>
            <Text style={styles.shopStatusText}>{[order.delivery_county, order.delivery_town, order.delivery_address].filter(Boolean).join(', ') || tr('Cinwaan lama hayo', 'No address')}</Text>
            {order.delivery_notes ? <Text style={styles.shopStatusText}>{tr('Qoraal gaarsiin:', 'Delivery notes:')} {order.delivery_notes}</Text> : null}
          </View>
          <Text style={styles.shopStatusText}>Order ID: {order.id}</Text>
          <Text style={styles.shopStatusText}>{new Date(order.created_at).toLocaleString()}</Text>
          {order.payment_status === 'paid' && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
              {order.status === 'pending' && <TouchableOpacity style={[styles.secondaryButton, { flexGrow: 1 }]} onPress={() => updateOrderTrackingStatus(order.id, 'processing')}><Text style={styles.secondaryButtonText}>{tr('Bilow diyaarinta', 'Start preparing')}</Text></TouchableOpacity>}
              {order.status === 'processing' && <TouchableOpacity style={[styles.secondaryButton, { flexGrow: 1 }]} onPress={() => updateOrderTrackingStatus(order.id, 'shipped')}><Text style={styles.secondaryButtonText}>{tr('Dalabka dir', 'Ship order')}</Text></TouchableOpacity>}
              {order.status === 'shipped' && <TouchableOpacity style={[styles.secondaryButton, { flexGrow: 1 }]} onPress={() => updateOrderTrackingStatus(order.id, 'delivered')}><Text style={styles.secondaryButtonText}>{tr('Xaqiiji gaarsiinta', 'Confirm delivery')}</Text></TouchableOpacity>}
              {order.status === 'delivered' && <Text style={styles.shopStatusText}>{tr('Dalabkan waa la gaarsiiyey.', 'This order has been delivered.')}</Text>}
            </View>
          )}
        </View>
      ))}

      <Text style={styles.sectionTitle}>{tr('Xaqiijinta aqoonsiga iibiyeyaasha', 'Seller Identity Verification')} ({pendingSellerVerifications.length})</Text>
      {pendingSellerVerifications.length === 0 ? <Text style={styles.emptyText}>{tr('Weli aqoonsi lama soo gudbin.', 'No identity documents have been submitted yet.')}</Text> : pendingSellerVerifications.map(verification => (
        <View key={'identity-' + verification.user_id} style={styles.shopStatusCard}>
          <Text style={styles.shopStatusTitle}>{verification.legal_name || tr('Magac lama bixin', 'Name not provided')}</Text>
          <Text style={styles.shopStatusText}>{verification.document_type === 'passport' ? 'Passport' : 'National ID'} · {verification.verification_status}</Text>
          <Text style={styles.shopStatusText}>Seller ID: {verification.user_id}</Text>
          <TouchableOpacity style={[styles.secondaryButton, { marginTop: 8 }]} onPress={() => void openSellerIdentityDocument(verification.document_path)}>
            <Text style={styles.secondaryButtonText}>{tr('Fur sawirka hore', 'View front image')}</Text>
          </TouchableOpacity>
          {verification.document_back_path ? <TouchableOpacity style={[styles.secondaryButton, { marginTop: 6 }]} onPress={() => void openSellerIdentityDocument(verification.document_back_path)}>
            <Text style={styles.secondaryButtonText}>{tr('Fur sawirka dambe', 'View back image')}</Text>
          </TouchableOpacity> : null}
          {verification.verification_status !== 'approved' && <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
            <TouchableOpacity style={[styles.primaryButton, { flex: 1, marginTop: 0 }]} onPress={() => void reviewSellerIdentity(verification.user_id, 'approved')}>
              <Text style={styles.buttonText}>{tr('Xaqiiji', 'Verify')}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.secondaryButton, { flex: 1, marginTop: 0, borderColor: '#D97757' }]} onPress={() => void reviewSellerIdentity(verification.user_id, 'rejected')}>
              <Text style={[styles.secondaryButtonText, { color: '#B42318' }]}>{tr('Diid', 'Reject')}</Text>
            </TouchableOpacity>
          </View>}
          {verification.rejection_reason ? <Text style={[styles.shopStatusText, { color: '#B42318', marginTop: 6 }]}>{verification.rejection_reason}</Text> : null}
        </View>
      ))}

      <Text style={styles.sectionTitle}>{tr("Codsiyada iibiyeyaasha", "Seller Applications")} ({pendingSellers.length})</Text>
      {pendingSellers.length === 0 ? <Text style={styles.emptyText}>{tr('Weli codsiyo dukaamo lama diiwaangelin.', 'No seller applications have been recorded yet.')}</Text> : pendingSellers.map(seller => (
        <View key={seller.id} style={styles.shopStatusCard}>
          <Text style={styles.shopStatusTitle}>{seller.shop_name || tr('Dukaan aan magac lahayn', 'Unnamed shop')}</Text>
          <Text style={styles.shopStatusText}>{seller.description || tr('Sharaxaad lama bixin', 'No description provided')}</Text>
          <Text style={styles.shopStatusText}>{seller.approved ? tr('Xaalad: La ansixiyey', 'Status: Approved') : tr('Xaalad: Ansixin sugaya', 'Status: Awaiting approval')}</Text>
          <Text style={styles.shopStatusText}>{tr('Xaqiijinta aqoonsiga:', 'Identity verification:')} {pendingSellerVerifications.find(v => v.user_id === seller.id)?.verification_status || tr('Lama soo gudbin', 'Not submitted')}</Text>
          <Text style={styles.shopStatusText}>Seller ID: {seller.id}</Text>
          <Text style={styles.shopStatusText}>{tr('La codsaday:', 'Applied:')} {seller.created_at ? new Date(seller.created_at).toLocaleString() : '—'}</Text>
          {!seller.approved && pendingSellerVerifications.some(v => v.user_id === seller.id && v.verification_status === 'approved') && <TouchableOpacity style={[styles.secondaryButton, { marginTop: 8 }]} onPress={() => approveSeller(seller.id)}>
            <Text style={styles.secondaryButtonText}>{tr('Ansixi iibiyahan', 'Approve this seller')}</Text>
          </TouchableOpacity>}
        </View>
      ))}

      <Text style={styles.sectionTitle}>{tr("Lacagaha dukaamada ($5 bishii)", "Shop Subscriptions ($5/month)")}</Text>
      {adminSubscriptions.length === 0 ? <Text style={styles.emptyText}>{tr('Weli subscription lama diiwaangelin.', 'No subscriptions have been recorded yet.')}</Text> : adminSubscriptions.map(sub => (
        <View key={sub.id} style={styles.shopStatusCard}>
          <Text style={styles.shopStatusTitle}>{sub.currency || 'USD'} {Number(sub.amount || 0).toFixed(2)} · {sub.status}</Text>
          <Text style={styles.shopStatusText}>Shop ID: {sub.shop_id}</Text>
          <Text style={styles.shopStatusText}>{tr('Bilow:', 'Started:')} {sub.started_at ? new Date(sub.started_at).toLocaleDateString() : '—'}</Text>
          <Text style={styles.shopStatusText}>{tr('Dhamaad:', 'Expires:')} {sub.expires_at ? new Date(sub.expires_at).toLocaleDateString() : '—'}</Text>
        </View>
      ))}

      <Text style={styles.sectionTitle}>{tr("Lambarada M-Pesa ee sugaya xaqiijinta", "Seller M-Pesa Numbers Awaiting Verification")}</Text>
      {adminPayoutPhoneRequests.length === 0 ? <Text style={styles.emptyText}>{tr('Ma jiraan lambarro sugaya xaqiijin.', 'No phone numbers awaiting verification.')}</Text> : adminPayoutPhoneRequests.map(request => (
        <View key={request.seller_id} style={styles.shopStatusCard}>
          <Text style={styles.shopStatusTitle}>{request.phone}</Text>
          <Text style={styles.shopStatusText}>Seller ID: {request.seller_id}</Text>
          <Text style={styles.shopStatusText}>{tr('Xaalad:', 'Status:')} {request.status}</Text>
          {request.status !== 'verified' ? (
            <>
              <Text style={styles.shopStatusText}>{tr('Ku dar lambarkan Payouts-ka Cyzora, xaqiiji, kadib geli channel ID-ga.', 'Add this number in Cyzora Payouts, verify it, then enter its channel ID.')}</Text>
              <TextInput
                style={styles.input}
                value={payoutChannelInputs[request.seller_id] || ''}
                onChangeText={(value) => setPayoutChannelInputs(current => ({ ...current, [request.seller_id]: value }))}
                placeholder="Cyzora channel ID"
                autoCapitalize="none"
              />
              <TouchableOpacity style={[styles.secondaryButton, { marginTop: 8 }]} onPress={() => saveSellerPayoutChannel(request)}>
                <Text style={styles.secondaryButtonText}>{tr('Xaqiiji lambarka iyo channel-ka', 'Verify phone and save channel')}</Text>
              </TouchableOpacity>
            </>
          ) : <Text style={[styles.shopStatusText, { color: '#167343', fontWeight: '800' }]}>{tr('Waa la xaqiijiyey.', 'Verified.')}</Text>}
        </View>
      ))}

      <Text style={styles.sectionTitle}>{tr("Codsiyada lacag-bixinta iibiyeyaasha", "Seller Payout Requests")}</Text>
      {adminPayoutRequests.length === 0 ? <Text style={styles.emptyText}>{tr('Weli codsi lacag-bixin ma jiro.', 'No payout requests yet.')}</Text> : adminPayoutRequests.map(req => (
        <View key={req.id} style={styles.shopStatusCard}>
          <Text style={styles.shopStatusTitle}>{money(Number(req.amount || 0), language)} · M-Pesa</Text>
          <Text style={styles.shopStatusText}>Seller ID: {req.seller_id}</Text>
          <Text style={styles.shopStatusText}>{tr('Lambarka M-Pesa:', 'M-Pesa number:')} {req.payout_account || '—'}</Text>
          <Text style={styles.shopStatusText}>{tr('Xaalad:', 'Status:')} {req.status}</Text>
          {(() => {
            const savedChannel = sellerPayoutChannels.find((item: any) => item.seller_id === req.seller_id);
            return savedChannel ? (
              <Text style={[styles.shopStatusText, { color: '#167343', fontWeight: '800' }]}>
                {tr('Cyzora channel waa la diiwaangeliyey:', 'Cyzora channel registered:')} {savedChannel.cyzora_channel_id}
              </Text>
            ) : (
              <Text style={[styles.shopStatusText, { color: '#9A5A13' }]}>
                {tr('Weli lama diiwaangelin Cyzora channel.', 'No verified Cyzora channel registered yet.')}
              </Text>
            );
          })()}
          {req.status === 'pending' ? (
            <View style={{ marginTop: 10 }}>
              <Text style={styles.label}>{tr('Cyzora verified channel ID', 'Verified Cyzora channel ID')}</Text>
              <TextInput
                style={styles.input}
                value={payoutChannelInputs[req.seller_id] || ''}
                onChangeText={(value) => setPayoutChannelInputs(current => ({ ...current, [req.seller_id]: value }))}
                placeholder="ch_..."
                autoCapitalize="none"
              />
              <TouchableOpacity style={[styles.secondaryButton, { marginTop: 8 }]} onPress={() => saveSellerPayoutChannel(req)}>
                <Text style={styles.secondaryButtonText}>{tr('Kaydi channel-ka iibiyaha', 'Save seller payout channel')}</Text>
              </TouchableOpacity>
            </View>
          ) : null}
          {req.admin_note ? <Text style={styles.shopStatusText}>{req.admin_note}</Text> : null}
          {req.status === 'pending' ? <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
            <TouchableOpacity
              style={[styles.secondaryButton, { flex: 1, opacity: payoutSubmitting ? 0.5 : 1 }]}
              disabled={payoutSubmitting || !sellerPayoutChannels.some((item: any) => item.seller_id === req.seller_id && item.status === 'verified')}
              onPress={() => Alert.alert(
                tr('Oggolow lacag-bixinta?', 'Approve this payout?'),
                tr('Tani waxay Cyzora u diri doontaa codsi M-Pesa oo lacag dhab ah ah. Hubi lambarka iyo qadarka ka hor oggolaanshaha.', 'This sends a real M-Pesa payout request to Cyzora. Check the phone number and amount before approving.'),
                [{ text: tr('Jooji', 'Cancel'), style: 'cancel' }, { text: tr('Oggolow oo dir', 'Approve & send'), onPress: () => approvePayoutRequest(req.id) }]
              )}
            >
              <Text style={styles.secondaryButtonText}>{tr('Oggolow oo M-Pesa u dir', 'Approve & pay via M-Pesa')}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.secondaryButton, { flex: 1 }]} onPress={() => updatePayoutRequestStatus(req.id, 'rejected')}><Text style={styles.secondaryButtonText}>{tr('Diid codsiga', 'Reject request')}</Text></TouchableOpacity>
          </View> : null}
        </View>
      ))}

      <Text style={styles.sectionTitle}>{tr('Codsiyada tirtirka akoonka', 'Account deletion requests')} ({adminDeletionRequests.filter(item => item.status === 'pending' || item.status === 'reviewing').length})</Text>
      {adminDeletionRequests.length === 0 ? <Text style={styles.emptyText}>{tr('Codsi tirtirid ma jiro.', 'No account deletion requests.')}</Text> : adminDeletionRequests.map(request => (
        <View key={request.id} style={styles.shopStatusCard}>
          <Text style={styles.shopStatusTitle}>{request.requester_email || request.requester_id}</Text>
          <Text style={styles.shopStatusText}>User ID: {request.requester_id}</Text>
          <Text style={styles.shopStatusText}>{tr('Xaalad:', 'Status:')} {request.status} · {new Date(request.requested_at).toLocaleString()}</Text>
          {request.status === 'pending' || request.status === 'reviewing' ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
            {request.status === 'pending' && <TouchableOpacity style={[styles.secondaryButton, { flex: 1 }]} onPress={() => updateAccountDeletionRequest(request.id, 'reviewing')}><Text style={styles.secondaryButtonText}>{tr('Bilow dib-u-eegista', 'Start review')}</Text></TouchableOpacity>}
            <TouchableOpacity style={[styles.secondaryButton, { flex: 1 }]} onPress={() => Alert.alert(tr('Xaqiiji tirtirka akoonka', 'Confirm account deletion'), tr('Tani waxay tirtiraysaa akoonka iyo xogta shakhsiga ah. Diiwaannada lacagaha iyo dalabyada ee loo baahan yahay waa la hayn karaa.', 'This permanently deletes the account and personal profile. Required order and payment records may be retained.'), [{ text: tr('Jooji', 'Cancel'), style: 'cancel' }, { text: tr('Tirtir akoonka', 'Delete account'), style: 'destructive', onPress: () => updateAccountDeletionRequest(request.id, 'completed') }])}><Text style={styles.secondaryButtonText}>{tr('Tirtir akoonka oo dhammee', 'Delete account & complete')}</Text></TouchableOpacity>
            <TouchableOpacity style={[styles.secondaryButton, { flex: 1 }]} onPress={() => updateAccountDeletionRequest(request.id, 'rejected')}><Text style={styles.secondaryButtonText}>{tr('Diid codsiga', 'Reject request')}</Text></TouchableOpacity>
          </View> : <Text style={styles.shopStatusText}>{request.processed_at ? new Date(request.processed_at).toLocaleString() : ''}</Text>}
        </View>
      ))}

      <Text style={styles.sectionTitle}>{tr("Dhaqdhaqaaqa wallet-ka iibiyeyaasha", "Seller Wallet Activity")}</Text>
      {adminWallet.length === 0 ? <Text style={styles.emptyText}>{tr('Weli dhaqdhaqaaq wallet ma jiro.', 'No wallet activity yet.')}</Text> : adminWallet.map(tx => (
        <View key={tx.id} style={styles.shopStatusCard}>
          <Text style={styles.shopStatusTitle}>{money(Number(tx.amount || 0), language)} · {tx.transaction_type}</Text>
          <Text style={styles.shopStatusText}>{tx.description || tr('Faahfaahin ma jirto', 'No details provided')}</Text>
          <Text style={styles.shopStatusText}>Seller ID: {tx.seller_id}</Text>
          <Text style={styles.shopStatusText}>Order ID: {tx.order_id || '—'}</Text>
        </View>
      ))}
    </View>
  );

  const renderAdvertisements = () => (
    <View style={styles.myShopScreen}>
      <View style={styles.myShopHeader}>
        <View style={styles.myShopHeaderIcon}><Text style={styles.myShopHeaderEmoji}>📣</Text></View>
        <View style={styles.myShopHeaderCopy}>
          <Text style={styles.myShopEyebrow}>{tr('ADEEG GOONI AH', 'SEPARATE SERVICE')}</Text>
          <Text style={styles.myShopTitle}>{tr('Xayeysiisyada', 'Advertisements')}</Text>
          <Text style={styles.myShopSubtitle}>{tr('Xayeysiiska badeecaddaadu waa adeeg ka madax-bannaan dukaankaaga.', 'Promote your products separately from your shop management.')}</Text>
        </View>
      </View>
      <View style={[styles.myShopPanel, { borderColor: '#D8C8E8', borderWidth: 1 }]}>
        <View style={styles.myShopSectionHeading}><Text style={styles.myShopSectionIcon}>📣</Text><View style={{ flex: 1 }}><Text style={styles.myShopSectionTitle}>{tr('Xayeysiis lacag leh', 'Paid Product Advertising')}</Text><Text style={styles.myShopHint}>{tr('Dooro badeecad, muddada iyo lambarka M-Pesa. Xayeysiiska waxaa la daabacayaa marka lacagta la xaqiijiyo oo maamulka ansixiyo.', 'Choose a product, duration and M-Pesa number. Your ad is published after payment verification and admin approval.')}</Text></View></View>
        <Text style={styles.label}>{tr('Dooro badeecadda', 'Choose your product')}</Text>
        {sellerProducts.length === 0 ? <Text style={styles.myShopHint}>{tr('Marka hore ku dar badeecad dukaankaaga.', 'Add a product to your shop first.')}</Text> : sellerProducts.map(item => <TouchableOpacity key={'seller-ad-'+item.id} onPress={() => setSellerAdProductId(item.id)} style={{ padding: 10, marginBottom: 6, borderRadius: 10, borderWidth: 1, borderColor: sellerAdProductId === item.id ? '#6B4AA0' : '#E7DFF0', backgroundColor: sellerAdProductId === item.id ? '#F3ECFA' : '#FFFFFF' }}><Text style={{ color: '#3D2D52', fontWeight: '800' }}>{item.name}</Text><Text style={styles.myShopHint}>{money(item.price, language)}</Text></TouchableOpacity>)}
        <Text style={styles.label}>{tr('Muddada xayeysiiska iyo qiimaha', 'Ad duration and price')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>{[{days:3,price:2},{days:7,price:5},{days:14,price:8},{days:30,price:15}].map(option => <TouchableOpacity key={'seller-ad-days-'+option.days} onPress={() => setSellerAdDuration(option.days)} style={{ paddingVertical: 9, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: sellerAdDuration === option.days ? '#6B4AA0' : '#E7DFF0', backgroundColor: sellerAdDuration === option.days ? '#F3ECFA' : '#FFFFFF' }}><Text style={{ color: '#4D376B', fontWeight: '900', fontSize: 12 }}>{option.days} {tr('maalmood','days')} · ${option.price}</Text></TouchableOpacity>)}</View>
        <Text style={styles.label}>{tr('Lambarka M-Pesa', 'M-Pesa phone number')}</Text>
        <TextInput style={styles.input} placeholder="07... ama 254..." value={sellerAdPhone} onChangeText={setSellerAdPhone} keyboardType="phone-pad" />
        <TouchableOpacity style={[styles.primaryButton, { marginTop: 10 }]} onPress={startSellerAdvertisementPayment} disabled={sellerAdPaying || sellerProducts.length === 0}>{sellerAdPaying ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>{tr('Ku bixi xayeysiiska Cyzora', 'Pay for ad with Cyzora M-Pesa')}</Text>}</TouchableOpacity>
        <TouchableOpacity style={styles.myShopOutlineButton} onPress={loadSellerAdvertisementPayments} disabled={sellerAdPaymentsLoading}>{sellerAdPaymentsLoading ? <ActivityIndicator color="#4D376B" /> : <Text style={styles.myShopOutlineButtonText}>{tr('Hubi xaaladda lacag-bixinta', 'Refresh payment status')}</Text>}</TouchableOpacity>
        {sellerAdPayments.map(payment => <View key={payment.id} style={{ borderTopWidth: 1, borderTopColor: '#EEE7F4', paddingTop: 9, marginTop: 9 }}><Text style={styles.myShopProductName}>{tr('Xayeysiis', 'Advertisement')} · {payment.duration_days} {tr('maalmood','days')} · ${Number(payment.amount_usd).toFixed(2)}</Text><Text style={styles.myShopHint}>KES {Number(payment.amount_kes).toLocaleString('en-KE')} · {payment.status === 'paid' ? tr('Lacagta waa la xaqiijiyey; maamulka ayaa ansixinaya.', 'Payment verified; awaiting admin approval.') : payment.status === 'published' ? tr('Xayeysiiska waa la daabacay.', 'Advertisement published.') : payment.status === 'failed' ? tr('Lacag-bixintu way fashilantay.', 'Payment failed.') : tr('Lacag-bixin sugaysa.', 'Payment pending.')}</Text></View>)}
      </View>
      <TouchableOpacity style={styles.myShopOutlineButton} onPress={() => setScreen('shop')}><Text style={styles.myShopOutlineButtonText}>{tr('← Ku noqo dukaankayga', '← Back to My Shop')}</Text></TouchableOpacity>
    </View>
  );

  const renderShop = () => (
    <View style={styles.myShopScreen}>
      <View style={[styles.myShopHeader, { backgroundColor: '#5700B8', borderRadius: 22, paddingVertical: 14, paddingHorizontal: 14, marginBottom: 14, minHeight: 140, borderWidth: 0, overflow: 'hidden', shadowColor: '#4B1487', shadowOpacity: 0.16, shadowRadius: 10, elevation: 4, position: 'relative' }]}>
        <Image source={require('./assets/imsiya-shop-icon.webp')} style={{ width: 60, height: 60, borderRadius: 0, marginRight: 12, backgroundColor: "transparent" }} resizeMode="contain" />
        <View style={{ width: 2, alignSelf: 'stretch', backgroundColor: '#E9D5FF', opacity: 0.95, marginRight: 12 }} />
        <View style={[styles.myShopHeaderCopy, { flex: 1, zIndex: 1 }]}>
          <Text style={[styles.myShopEyebrow, { color: '#FFE52E', fontSize: 16, letterSpacing: 0.5, fontWeight: '900' }]}>{tr("IMSIYA IIBIYE", "IMSIYA SELLER")}</Text>
          <Text style={[styles.myShopTitle, { color: '#FFFFFF', fontSize: 27, lineHeight: 32, marginTop: 3 }]}>{tr("Dukaankayga", "My Shop")}</Text>
          <Text style={[styles.myShopSubtitle, { color: '#FFFFFF', fontSize: 16, lineHeight: 20, marginTop: 2 }]}>{tr("Maamul dukaankaaga iyo alaabta aad iibiso.", "Manage your shop and the products you sell.")}</Text>
        </View>
        <Text style={{ position: 'absolute', right: 8, top: 10, fontSize: 76, opacity: 0.12 }}>🌍</Text>
        <View style={{ position: 'absolute', right: -15, bottom: 9, width: 145, height: 5, borderRadius: 8, backgroundColor: '#A855F7', transform: [{ rotate: '-17deg' }] }} />
      </View>
      {shopLoading ? (
        <View style={styles.myShopLoading}><ActivityIndicator size="large" color="#4D376B" /><Text style={styles.myShopHint}>{tr("Dukaanka waa la soo rarayaa...", "Loading your shop...")}</Text></View>
      ) : (
        <>
          {expandedShopSection === 'details' && (
          <>
          <View style={styles.myShopPanel}>
            <View style={styles.myShopSectionHeading}>
              <Text style={styles.myShopSectionIcon}>✦</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.myShopSectionTitle}>{tr("Xogta dukaanka", "Shop Details")}</Text>
                <Text style={styles.myShopHint}>{tr("Macluumaadka ay macaamiishu arki doonaan.", "Information customers will see.")}</Text>
              </View>
            </View>
            <Text style={styles.label}>{tr("Magaca dukaanka", "Shop Name")}</Text>
            <TextInput style={styles.input} placeholder={deliveryTr('Tusaale: IMSIYA Market', 'Example: IMSIYA Market', 'Mfano: IMSIYA Market', 'مثال: IMSIYA Market')} value={shopName} onChangeText={setShopName} />
            <Text style={styles.label}>{tr("Sharaxaadda dukaanka", "Shop Description")}</Text>
            <TextInput style={[styles.input, styles.multilineInput]} placeholder={tr("Wax ka sheeg dukaankaaga...", "Tell customers about your shop...")} value={shopDescription} onChangeText={setShopDescription} multiline />
            <Text style={styles.label}>{deliveryTr('Lambarka telefoonka dukaanka', 'Shop phone number', 'Nambari ya simu ya duka', 'رقم هاتف المتجر')}</Text>
            <TextInput style={styles.input} placeholder={deliveryTr('Tusaale: +254 712 345 678', 'Example: +254 712 345 678', 'Mfano: +254 712 345 678', 'مثال: +254 712 345 678')} value={shopPhone} onChangeText={setShopPhone} keyboardType="phone-pad" />
            <Text style={styles.label}>{deliveryTr('Dalka dukaanka', 'Shop country', 'Nchi ya duka', 'بلد المتجر')}</Text>
            <View style={{ alignSelf: 'flex-start', paddingVertical: 9, paddingHorizontal: 15, borderRadius: 18, borderWidth: 1, borderColor: '#6D28D9', backgroundColor: '#F2EAFB', marginBottom: 10 }}>
              <Text style={{ color: '#4D376B', fontSize: 13, fontWeight: '900' }}>🇰🇪 Kenya</Text>
            </View>
            <View style={{ marginTop: 2, marginBottom: 12 }}>
              <Text style={styles.label}>{deliveryTr('County-ga dukaanka', 'Shop county', 'Kaunti ya duka', 'مقاطعة المتجر')}</Text>
              <Text style={styles.myShopHint}>{deliveryTr('Dooro mid ka mid ah 47-ka County ee Kenya.', 'Choose one of Kenya’s 47 counties.', 'Chagua mojawapo ya kaunti 47 za Kenya.', 'اختر واحدة من مقاطعات كينيا الـ47.')}</Text>
              <TouchableOpacity onPress={() => setShopCountyModalOpen(true)} activeOpacity={0.85} style={{ minHeight: 48, borderRadius: 13, borderWidth: 1, borderColor: '#D8D2E0', backgroundColor: '#FFFFFF', paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text style={{ color: shopCounty ? '#443B4D' : '#8B8492', fontSize: 14, fontWeight: '700' }}>{shopCounty || deliveryTr('Dooro county-ga', 'Select county')}</Text>
                <Text style={{ color: '#6D28D9', fontSize: 20, fontWeight: '900' }}>⌄</Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.myShopHint}>{deliveryTr('Dooro dalka dukaankaagu ka shaqeeyo si macaamiishu uga heli karaan Global Discovery.', 'Choose where your shop operates so customers can find it in Global Discovery.', 'Chagua nchi ambako duka lako linafanya kazi ili wateja wakupate.', 'اختر البلد الذي يعمل فيه متجرك ليتمكن العملاء من العثور عليه.')}</Text>
            <Text style={styles.myShopHint}>{deliveryTr('Macmiishu waxay lambarkan ka wici karaan bogga alaabtaada.', 'Customers can call this number from your product page.', 'Wateja wanaweza kupiga nambari hii kutoka ukurasa wa bidhaa yako.', 'يمكن للعملاء الاتصال بهذا الرقم من صفحة المنتج.')}</Text>
            <TouchableOpacity style={styles.primaryButton} onPress={createOrUpdateShop} disabled={shopLoading}>
              <Text style={styles.buttonText}>{tr("Kaydi xogta dukaanka", "Save Shop Details")}</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.myShopPanel}>
            <Text style={styles.myShopSectionTitle}>🛡️ {tr('Xaqiijinta aqoonsiga iibiyaha', 'Seller Identity Verification')}</Text>
            <Text style={styles.myShopHint}>{tr('Si aad dukaan u furato, soo gudbi National ID ama Passport. Sawirrada waxaa lagu kaydinayaa meel gaar ah oo macaamiisha kale aysan arki karin.', 'To open a shop, submit a National ID or Passport. Images are stored privately and cannot be viewed by other customers.')}</Text>
            <Text style={styles.label}>{tr('Magacaaga oo buuxa (sida ku qoran aqoonsiga)', 'Full legal name (as shown on your document)')}</Text>
            <TextInput style={styles.input} value={sellerLegalName} onChangeText={setSellerLegalName} placeholder={tr('Magaca sharci ah', 'Legal full name')} />
            <Text style={styles.label}>{tr('Nooca aqoonsiga', 'Document type')}</Text>
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
              <TouchableOpacity style={[styles.secondaryButton, { flex: 1, marginTop: 0, backgroundColor: sellerIdentityDocumentType === 'national_id' ? '#EFE6FA' : '#FFFFFF', borderColor: sellerIdentityDocumentType === 'national_id' ? '#6B4AA0' : '#D8D2E0' }]} onPress={() => { setSellerIdentityDocumentType('national_id'); setSellerIdentityBack(null); }}>
                <Text style={styles.secondaryButtonText}>National ID</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.secondaryButton, { flex: 1, marginTop: 0, backgroundColor: sellerIdentityDocumentType === 'passport' ? '#EFE6FA' : '#FFFFFF', borderColor: sellerIdentityDocumentType === 'passport' ? '#6B4AA0' : '#D8D2E0' }]} onPress={() => { setSellerIdentityDocumentType('passport'); setSellerIdentityBack(null); }}>
                <Text style={styles.secondaryButtonText}>Passport</Text>
              </TouchableOpacity>
            </View>
            <TouchableOpacity style={styles.secondaryButton} onPress={() => void pickSellerIdentityDocument('front')}>
              <Text style={styles.secondaryButtonText}>{sellerIdentityDocumentType === 'passport' ? tr('Dooro bogga xogta Passport-ka', 'Choose Passport biodata page') : tr('Dooro dhinaca hore ee ID-ga', 'Choose front of National ID')}</Text>
            </TouchableOpacity>
            {sellerIdentityFront ? <Image source={{ uri: sellerIdentityFront.uri }} style={{ width: 150, height: 92, borderRadius: 10, marginTop: 8 }} resizeMode="cover" /> : null}
            {sellerIdentityDocumentType === 'national_id' ? <>
              <TouchableOpacity style={[styles.secondaryButton, { marginTop: 8 }]} onPress={() => void pickSellerIdentityDocument('back')}>
                <Text style={styles.secondaryButtonText}>{tr('Dooro dhinaca dambe ee ID-ga', 'Choose back of National ID')}</Text>
              </TouchableOpacity>
              {sellerIdentityBack ? <Image source={{ uri: sellerIdentityBack.uri }} style={{ width: 150, height: 92, borderRadius: 10, marginTop: 8 }} resizeMode="cover" /> : null}
            </> : null}
            {sellerIdentityVerification ? <View style={{ marginTop: 12, padding: 10, borderRadius: 10, backgroundColor: sellerIdentityVerification.verification_status === 'approved' ? '#EAF7EE' : sellerIdentityVerification.verification_status === 'rejected' ? '#FFF1F0' : '#F4EFFA' }}>
              <Text style={{ color: sellerIdentityVerification.verification_status === 'approved' ? '#176B35' : sellerIdentityVerification.verification_status === 'rejected' ? '#B42318' : '#5B3B7A', fontWeight: '900' }}>
                {tr('Xaaladda aqoonsiga:', 'Identity status:')} {sellerIdentityVerification.verification_status === 'approved' ? tr('La xaqiijiyey ✓', 'Verified ✓') : sellerIdentityVerification.verification_status === 'rejected' ? tr('Waa la diiday', 'Rejected') : tr('Dib-u-eegis sugaya', 'Pending review')}
              </Text>
              {sellerIdentityVerification.rejection_reason ? <Text style={{ color: '#B42318', fontSize: 12, marginTop: 4 }}>{sellerIdentityVerification.rejection_reason}</Text> : null}
            </View> : null}
            <TouchableOpacity style={[styles.primaryButton, { marginTop: 12 }]} onPress={() => void submitSellerIdentityVerification()} disabled={sellerIdentityUploading}>
              {sellerIdentityUploading ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.buttonText}>{tr('Gudbi aqoonsiga si loo xaqiijiyo', 'Submit identity for verification')}</Text>}
            </TouchableOpacity>
          </View>
          </>

          )}

          {expandedShopSection === 'details' && myShop && (
            <View style={styles.myShopStatusPanel}>
              <View style={styles.myShopStatusTop}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.myShopEyebrow}>{tr("XAALADDA DUKAANKA", "SHOP STATUS")}</Text>
                  <Text style={styles.myShopStatusName}>{myShop.shop_name}</Text>
                </View>
                <View style={[styles.myShopStatusPill, myShop.active ? styles.myShopStatusOpen : styles.myShopStatusPending]}>
                  <Text style={[styles.myShopStatusPillText, myShop.active ? styles.myShopStatusOpenText : styles.myShopStatusPendingText]}>{myShop.active ? tr("● Furan", "● Open") : tr("● Sugaya", "● Pending")}</Text>
                </View>
              </View>
              {!myShop.active && (
                <Text style={styles.myShopHint}>
                  {shopApprovalMessageFor(languageRef.current)}
                </Text>
              )}
              {shopSubscriptionNotifications.length > 0 && (
                <View style={{ marginTop: 14, marginBottom: 12, padding: 13, borderRadius: 16, borderWidth: 1, borderColor: '#E5D5F5', backgroundColor: '#FAF6FF' }}>
                  <Text style={{ color: '#5B238A', fontSize: 15, fontWeight: '900', marginBottom: 9 }}>🔔 {tr('Ogeysiisyada rukhsadda', 'Shop subscription reminders')}</Text>
                  {shopSubscriptionNotifications.map((notice: any) => (
                    <View key={notice.id} style={{ paddingVertical: 9, borderTopWidth: 1, borderTopColor: '#EDE3F5' }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <Text style={{ flex: 1, color: '#32134F', fontSize: 13, fontWeight: '800' }}>{notice.title}</Text>
                        {!notice.read_at && <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: '#7B22D5' }} />}
                      </View>
                      <Text style={{ color: '#62556F', fontSize: 12, lineHeight: 18, marginTop: 4 }}>{notice.message}</Text>
                      <Text style={{ color: '#7B22D5', fontSize: 11, fontWeight: '700', marginTop: 4 }}>{tr('Dhacaya:', 'Expires:')} {new Date(notice.expires_at).toLocaleDateString()}</Text>
                      {!notice.read_at && (
                        <TouchableOpacity onPress={async () => {
                          const { error } = await supabase.from('shop_subscription_notifications').update({ read_at: new Date().toISOString() }).eq('id', notice.id);
                          if (!error) setShopSubscriptionNotifications(current => current.map(item => item.id === notice.id ? { ...item, read_at: new Date().toISOString() } : item));
                        }} style={{ alignSelf: 'flex-start', marginTop: 6 }}>
                          <Text style={{ color: '#6D28A8', fontSize: 12, fontWeight: '800' }}>{tr('Akhris ku calaamadee', 'Mark as read')}</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  ))}
                </View>
              )}
              <Text style={styles.myShopHint}>{tr("Qiimaha adeegga dukaanka", "Shop subscription")}</Text>
              <Text style={styles.myShopSubscription}>$5 <Text style={styles.myShopSubscriptionPeriod}>{tr("USD / bishii", "USD / month")}</Text></Text>
              <TouchableOpacity style={styles.myShopOutlineButton} onPress={loadMyShop} disabled={shopLoading}>
                <Text style={styles.myShopOutlineButtonText}>{tr("↻  Hubi xaaladda dukaanka", "↻  Check Shop Status")}</Text>
              </TouchableOpacity>
              {!myShop.active && (
                <>
                  <TextInput style={styles.input} value={subscriptionPhone} onChangeText={setSubscriptionPhone} placeholder={tr("Lambarka M-Pesa (07... ama 254...)", "M-Pesa phone number (07... or 254...)")} keyboardType="phone-pad" />
                  <TouchableOpacity style={styles.primaryButton} onPress={payShopSubscriptionCyzora} disabled={paymentLoading}>
                    {paymentLoading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>{tr("Ku bixi $5 M-Pesa", "Pay $5 with M-Pesa")}</Text>}
                  </TouchableOpacity>

                  {!!paymentError && <Text style={styles.errorText}>{paymentError}</Text>}
                </>
              )}
              {!!paymentError && (
                <Text style={{ color: '#B42318', marginTop: 10, fontSize: 13, lineHeight: 19 }}>
                  {paymentError}
                </Text>
              )}
            </View>
          )}


          <View style={{ gap: 12, marginTop: 2, marginBottom: 20 }}>
            {[
              { key: 'details', icon: '⚙︎', title: tr('Maamulka Dukaanka', 'Shop Management'), subtitle: tr('Xogta dukaanka iyo rukhsadda $5 bishii', 'Shop details & $5 monthly subscription') },
              { key: 'products', icon: '▣', title: tr('Alaabtayda', 'My Products'), subtitle: tr('Ku dar, tafatir ama tirtir alaabta', 'Add, edit or remove products') },
              { key: 'orders', icon: '▤', title: tr('Dalabyada', 'Orders'), subtitle: tr('La soco dalabyada macaamiisha', 'Manage customer orders') },
            ].map(item => (
              <TouchableOpacity key={item.key} onPress={() => setExpandedShopSection(current => current === item.key ? '' : item.key)} activeOpacity={0.86} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', borderWidth: expandedShopSection === item.key ? 1.5 : 1, borderColor: expandedShopSection === item.key ? '#7B22D5' : '#EEE7F5', borderRadius: 22, paddingVertical: 10, paddingHorizontal: 10, minHeight: 82, shadowColor: '#4B1487', shadowOpacity: 0.08, shadowRadius: 8, elevation: 2 }}>
                <View style={{ width: 60, height: 60, borderRadius: 30, backgroundColor: '#F3E8FF', alignItems: 'center', justifyContent: 'center', marginRight: 13 }}>
                  <Text style={{ fontSize: 29, color: '#7419C8', fontWeight: '700' }}>{item.icon}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: '#26133F', fontSize: 18, fontWeight: '900' }}>{item.title}</Text>
                  <Text style={{ color: '#756B83', fontSize: 13, lineHeight: 18, marginTop: 2 }}>{item.subtitle}</Text>
                </View>
                <Text style={{ color: '#7419C8', fontSize: 29, fontWeight: '700', marginLeft: 8 }}>›</Text>
              </TouchableOpacity>
            ))}
          </View>
          {expandedShopSection === 'orders' && (
          <>
          <View style={styles.myShopSectionBar}>
            <View style={{ flex: 1 }}>
              <Text style={styles.myShopSectionTitle}>{tr("Dalabyada dukaankayga", "Shop Orders")}</Text>
              <Text style={styles.myShopHint}>{tr("La soco iibka iyo dalabyada macaamiisha.", "Track customer purchases and sales orders.")}</Text>
            </View>
            <Text style={styles.myShopSectionIcon}>📦</Text>
          </View>
          <TouchableOpacity style={styles.myShopActionButton} onPress={() => { setScreen('seller-orders'); loadMySellerOrders(); }}>
            <Text style={styles.myShopActionIcon}>🧾</Text>
            <Text style={styles.myShopActionText}>{tr("Eeg dalabyada iibka", "View Sales Orders")}</Text>
            <Text style={styles.myShopActionArrow}>›</Text>
          </TouchableOpacity>
          </>
          )}
          {expandedShopSection === 'products' && (
          <>
          <View style={styles.myShopSectionBar}>
            <View style={{ flex: 1 }}>
              <Text style={styles.myShopSectionTitle}>{tr("Alaabtayda", "My Products")}</Text>
              <Text style={styles.myShopHint}>{deliveryTr('Maamul badeecooyinka aad iibinayso.', 'Manage the products you sell.', 'Dhibiti bidhaa unazouza.', 'أدر المنتجات التي تبيعها.')}</Text>
            </View>
            <Text style={styles.myShopSectionIcon}>🍰</Text>
          </View>
          <TouchableOpacity style={styles.myShopOutlineButton} onPress={loadMySellerProducts} disabled={sellerProductsLoading}>
            {sellerProductsLoading ? <ActivityIndicator size="small" color="#4D376B" /> : <Text style={styles.myShopOutlineButtonText}>↻  {tr("Cusboonaysii alaabta", "Refresh Products")}</Text>}
          </TouchableOpacity>
          {sellerProductsLoading ? <ActivityIndicator color="#4D376B" /> : sellerProducts.length === 0 ? (
            <View style={styles.myShopEmpty}>
              <Text style={styles.myShopEmptyIcon}>🧁</Text>
              <Text style={styles.myShopEmptyTitle}>{tr("Weli alaab kuma jirto", "No products yet")}</Text>
              <Text style={styles.myShopHint}>{tr("Ku dar alaabtaada koowaad si macaamiishu u arkaan.", "Add your first product so customers can discover it.")}</Text>
            </View>
          ) : sellerProducts.map(item => (
            <View key={item.id} style={styles.myShopProductCard}>
              {item.image_url ? <Image source={{ uri: item.image_url }} style={styles.myShopProductImage} resizeMode="cover" /> : <View style={styles.myShopProductPlaceholder}><Text style={{ fontSize: 27 }}>🍰</Text></View>}
              <View style={styles.myShopProductInfo}>
                <Text style={styles.myShopProductName}>{item.name}</Text>
                <Text style={styles.myShopProductPrice}>{money(item.price, language)}</Text>
                {!!item.size_options?.length && <Text style={styles.myShopHint}>{deliveryTr('Cabbirrada:', 'Sizes:', 'Ukubwa:', 'المقاسات:')} {item.size_options.join(', ')}</Text>}
                {item.original_price != null && item.original_price > item.price ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                    <Text style={{ color: '#8A8292', fontSize: 12, textDecorationLine: 'line-through' }}>{money(item.original_price, language)}</Text>
                    <Text style={{ color: '#16834A', fontSize: 11, fontWeight: '900' }}>-{Math.round((1 - item.price / item.original_price) * 100)}% OFF</Text>
                  </View>
                ) : null}
                <Text style={styles.myShopHint}>{tr("Kaydka", "Stock")}: {item.stock}</Text>
                <View style={styles.myShopProductActions}>
                  <TouchableOpacity style={styles.myShopEditButton} onPress={() => beginEditProduct(item)}><Text style={styles.myShopEditText}>{tr("Tafatir", "Edit")}</Text></TouchableOpacity>
                  <TouchableOpacity style={styles.myShopDeleteButton} onPress={() => deleteSellerProduct(item.id)}><Text style={styles.myShopDeleteText}>{tr("Tirtir", "Delete")}</Text></TouchableOpacity>
                </View>
              </View>
            </View>
          ))}

          <View style={styles.myShopPanel}>
            <View style={styles.myShopSectionHeading}>
              <Text style={styles.myShopSectionIcon}>{editingProductId ? "✎" : "＋"}</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.myShopSectionTitle}>{editingProductId ? tr("Tafatir alaabta", "Edit Product") : tr("Ku dar alaab cusub", "Add a New Product")}</Text>
                <Text style={styles.myShopHint}>{tr("Geli faahfaahinta alaabtaada.", "Enter the details of your product.")}</Text>
              </View>
            </View>
            {editingProductId && <TouchableOpacity style={styles.myShopCancelEdit} onPress={() => { setEditingProductId(null); setProductName(''); setProductDescription(''); setProductPrice(''); setProductOriginalPrice(''); setProductStock('10'); setProductImages([]); setProductImageMimeTypes([]); setProductCategory('Fashion & Clothing'); setProductCategoryIsShoes(false); setProductSizeOptions([]); }}><Text style={styles.refreshText}>{tr("Jooji tafatirka", "Cancel Editing")}</Text></TouchableOpacity>}
            <Text style={styles.label}>{tr("Magaca alaabta", "Product Name")}</Text>
            <TextInput style={styles.input} placeholder={deliveryTr('Magaca badeecadda', 'Product name', 'Jina la bidhaa', 'اسم المنتج')} value={productName} onChangeText={setProductName} />
            <Text style={styles.label}>{tr("Sharaxaadda", "Description")}</Text>
            <TextInput style={styles.input} placeholder={tr("Sharax alaabta", "Describe the product")} value={productDescription} onChangeText={setProductDescription} />
            <Text style={styles.label}>{deliveryTr('Qiimaha hadda (KSh)', 'Current price (KSh)', 'Bei ya sasa (KSh)', 'السعر الحالي (KSh)')}</Text>
            <TextInput style={styles.input} placeholder="Example: 7,999" value={productPrice} onChangeText={setProductPrice} keyboardType="decimal-pad" />
            <Text style={styles.label}>{deliveryTr('Qiimihii hore (ikhtiyaari)', 'Original price (optional)', 'Bei ya awali (si lazima)', 'السعر الأصلي (اختياري)')}</Text>
            <TextInput style={styles.input} placeholder="Example: 9,999" value={productOriginalPrice} onChangeText={setProductOriginalPrice} keyboardType="decimal-pad" />
            <Text style={styles.myShopHint}>{deliveryTr('Haddii qiimihii hore ka sarreeyo kan hadda, macmiilku wuxuu arki doonaa qiimihii hore oo xarriiqan iyo qiimo-dhimista.', 'If the original price is higher, customers see it crossed out beside the current price and discount.', 'Ikiwa bei ya awali ni ya juu, wateja wataona bei ya awali ikiwa imekatwa pamoja na punguzo.', 'إذا كان السعر الأصلي أعلى، سيرى العملاء السعر القديم مشطوباً بجانب السعر الحالي والخصم.')}</Text>
            <Text style={styles.label}>{tr("Tirada kaydka", "Stock Quantity")}</Text>
            <TextInput style={styles.input} placeholder="10" value={productStock} onChangeText={setProductStock} keyboardType="numeric" />
            <Text style={styles.label}>{tr("Sawirrada alaabta (ugu badnaan 5)", "Product Photos (up to 5)")}</Text>
            <TouchableOpacity style={styles.myShopOutlineButton} onPress={chooseProductImageMode} disabled={productImageUploading || productImagePicking || productImages.length >= 5}>
              <Text style={styles.myShopOutlineButtonText}>{tr("＋  Ku dar sawir", "＋  Add Photo")} ({productImages.length}/5)</Text>
            </TouchableOpacity>
            {productImages.length > 0 ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 10 }}>{productImages.map((uri, index) => <View key={'selected-product-image-' + index} style={{ position: 'relative' }}><Image source={{ uri }} style={{ width: 88, height: 88, borderRadius: 10 }} resizeMode="cover" /><TouchableOpacity onPress={() => { setProductImages(current => current.filter((_, i) => i !== index)); setProductImageMimeTypes(current => current.filter((_, i) => i !== index)); }} style={{ position: 'absolute', top: 3, right: 3, backgroundColor: '#8B1E2D', borderRadius: 12, width: 24, height: 24, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#fff', fontWeight: '700' }}>×</Text></TouchableOpacity>{index === 0 ? <Text style={{ fontSize: 10, color: '#4D376B', fontWeight: '700', textAlign: 'center' }}>{tr("Sawirka koowaad", "Main photo")}</Text> : null}</View>)}</View> : null}
            <Text style={styles.myShopHint}>{tr("Dooro Fit si sawirka oo dhan u muuqdo, ama Crop si aad geesaha u jiiddo una hagaajiso 4:3. Waxaad ku dari kartaa 1 ilaa 5 sawir; JPG, PNG ama WEBP, ugu badnaan 5 MB midkiiba.", "Choose Fit to show the whole photo, or Crop to drag the edges and adjust it to 4:3. Add 1 to 5 photos; JPG, PNG or WEBP, up to 5 MB each.")}</Text>
            <Text style={styles.label}>{tr("Qaybta alaabta", "Product Category")}</Text>
            <Text style={styles.myShopHint}>{deliveryTr('Marka hore dooro qaybta weyn, kadibna taabo qaybta hoose ee ku habboon alaabtaada.', 'Choose the matching subcategory under each main category. Main category headings are not selectable.', 'Chagua sehemu ndogo inayofaa chini ya kila kundi kuu.', 'اختر القسم الفرعي المناسب تحت كل فئة رئيسية.')}</Text>
            <View style={{ gap: 7, marginTop: 6 }}>
              {categoryRows.filter(item => !item.parent_id).sort((a, b) => {
                const priority = ['fashion & clothing', 'shoes & bags', 'home & kitchen', 'phones & electronics', 'beauty & personal care', 'baby & kids', 'sports & outdoors', 'food & groceries', 'all sweets', 'automotive', 'books & stationery', 'tools & hardware', 'garden & outdoor', 'other products'];
                const ai = priority.indexOf(a.name.trim().toLocaleLowerCase());
                const bi = priority.indexOf(b.name.trim().toLocaleLowerCase());
                return (ai < 0 ? 999 : ai) - (bi < 0 ? 999 : bi) || a.name.localeCompare(b.name);
              }).map(parent => {
                const descendants = getProductCategoryDescendants(parent.id);
                const shoes = isShoesCategoryRow(parent);
                const selected = productCategory === parent.name;
                return (
                  <View key={parent.id} style={{ borderWidth: 1, borderColor: '#E7DDF1', borderRadius: 10, paddingHorizontal: 9, paddingVertical: 7, backgroundColor: selected ? '#F5EFFB' : '#FFFFFF' }}>
                    <TouchableOpacity disabled={descendants.length > 0 && !shoes} onPress={() => {
                      if (descendants.length > 0 && !shoes) return;
                      setProductCategory(parent.name);
                      setProductCategoryIsShoes(shoes);
                      setProductSizeOptions(current => current.filter(size => shoes ? SHOE_SIZES.includes(size) : ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'].includes(size)));
                    }} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: descendants.length ? 4 : 0, opacity: descendants.length > 0 && !shoes ? 0.88 : 1 }}>
                      <Text style={{ fontSize: 19, marginRight: 9 }}>{/fashion|clothing/i.test(parent.name) ? '👕' : /shoe|bag/i.test(parent.name) ? '👟' : /home|kitchen/i.test(parent.name) ? '🏠' : /electronics|phone/i.test(parent.name) ? '📱' : /beauty|personal/i.test(parent.name) ? '💄' : /baby|kids/i.test(parent.name) ? '🧸' : /sport/i.test(parent.name) ? '⚽' : /sweet|food|grocer/i.test(parent.name) ? '🍰' : /automotive/i.test(parent.name) ? '🚗' : /book|stationery/i.test(parent.name) ? '📚' : /tool|hardware/i.test(parent.name) ? '🛠️' : /garden/i.test(parent.name) ? '🌿' : '⭐'}</Text>
                      <Text style={{ flex: 1, color: '#302044', fontWeight: '900', fontSize: 14 }}>{translateMarketplaceCategory(parent.name, language)}</Text>
                      {selected ? <Text style={{ color: '#6B4AA0', fontWeight: '900' }}>✓</Text> : null}
                    </TouchableOpacity>
                    {descendants.length > 0 && (
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, paddingLeft: 26 }}>
                        {descendants.map(child => {
                          const childIsShoes = isShoesCategoryRow(child);
                          return (
                            <TouchableOpacity key={child.id} onPress={() => {
                              setProductCategory(child.name);
                              setProductCategoryIsShoes(childIsShoes);
                              setProductSizeOptions(current => current.filter(size => childIsShoes ? SHOE_SIZES.includes(size) : ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'].includes(size)));
                            }} style={[styles.categoryButton, styles.categoryCompactButton, productCategory === child.name && styles.categorySelected]}>
                              <Text style={[styles.categoryText, productCategory === child.name && styles.categorySelectedText]}>{translateMarketplaceCategory(child.name, language)}</Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    )}
                  </View>
                );
              })}
            </View>
            {(isClothingProductCategory(productCategory) || productCategoryIsShoes || isShoesProductCategory(productCategory)) && (
              <View style={{ marginTop: 12, marginBottom: 14 }}>
                <Text style={styles.label}>{deliveryTr('Cabbirka alaabta', 'Product sizes', 'Ukubwa wa bidhaa', 'مقاسات المنتج')}</Text>
                <Text style={styles.myShopHint}>{deliveryTr('Dooro cabbirrada ay alaabtu leedahay.', 'Select the available sizes for this product.', 'Chagua ukubwa unaopatikana wa bidhaa hii.', 'اختر المقاسات المتاحة لهذا المنتج.')}</Text>
                <View style={styles.categoryChoices}>
                  {((isClothingProductCategory(productCategory) && !productCategoryIsShoes && !isShoesProductCategory(productCategory)) ? ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'] : SHOE_SIZES).map(size => (
                    <TouchableOpacity key={size} style={[styles.categoryButton, productSizeOptions.includes(size) && styles.categorySelected]} onPress={() => setProductSizeOptions(current => current.includes(size) ? current.filter(item => item !== size) : [...current, size])}>
                      <Text style={[styles.categoryText, productSizeOptions.includes(size) && styles.categorySelectedText]}>{size}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            )}
            <View style={{ marginTop: 14, marginBottom: 14 }}>
              <Text style={styles.label}>{deliveryTr('Midabada alaabta', 'Product colors', 'Rangi za bidhaa', 'ألوان المنتج')}</Text>
              <Text style={styles.myShopHint}>{deliveryTr('Taabo midabada alaabta ku jira.', 'Tap the colors available for this product.', 'Gusa rangi zinazopatikana.', 'اختر ألوان المنتج المتاحة.')}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 13, marginTop: 10, marginBottom: 8 }}>
                {[
                  { name: 'Black', hex: '#171717' }, { name: 'White', hex: '#FFFFFF' },
                  { name: 'Red', hex: '#E53935' }, { name: 'Blue', hex: '#246BFD' },
                  { name: 'Green', hex: '#239B56' }, { name: 'Yellow', hex: '#F4D03F' },
                  { name: 'Pink', hex: '#F48FB1' }, { name: 'Purple', hex: '#8E44AD' },
                  { name: 'Grey', hex: '#9E9E9E' }, { name: 'Brown', hex: '#795548' },
                  { name: 'Beige', hex: '#D8C3A5' }, { name: 'Silver', hex: '#C0C0C0' },
                  { name: 'Gold', hex: '#D4AF37' },
                ].map(color => {
                  const selected = productVariantColors.includes(color.name);
                  return (
                    <TouchableOpacity
                      key={color.name}
                      accessibilityRole="checkbox"
                      accessibilityLabel={color.name}
                      accessibilityState={{ checked: selected }}
                      onPress={() => setProductVariantColors(current => current.includes(color.name) ? current.filter(v => v !== color.name) : [...current, color.name])}
                      style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: color.hex, borderWidth: selected ? 3 : 1, borderColor: selected ? '#6B4AA0' : (color.name === 'White' || color.name === 'Yellow' || color.name === 'Beige' ? '#B8AFC2' : '#E4DCEC'), alignItems: 'center', justifyContent: 'center', margin: 2, elevation: selected ? 3 : 0 }}
                    >
                      {selected ? <Text style={{ color: ['White','Yellow','Beige','Silver'].includes(color.name) ? '#30283A' : '#FFFFFF', fontSize: 22, fontWeight: '900' }}>✓</Text> : null}
                    </TouchableOpacity>
                  );
                })}
              </View>
              {productVariantColors.length > 0 && (
                <Text style={styles.myShopHint}>
                  {deliveryTr('La doortay: ', 'Selected: ', 'Zilizochaguliwa: ', 'تم الاختيار: ')}{productVariantColors.join(', ')}
                </Text>
              )}
              {!(isClothingProductCategory(productCategory) || productCategoryIsShoes || isShoesProductCategory(productCategory)) && (
                <View style={{ marginTop: 14 }}>
                  <Text style={styles.label}>{deliveryTr('Model / Nooc / Capacity', 'Model / Type / Capacity', 'Modeli / Aina / Uwezo', 'الطراز / النوع / السعة')}</Text>
                  <View style={styles.categoryChoices}>
                    {(/electronics|phone|computer|camera|tablet|television/i.test(productCategory) ? ['64 GB','128 GB','256 GB','512 GB','1 TB','Standard','Pro','Max'] : /home|kitchen/i.test(productCategory) ? ['Small','Medium','Large','Set of 2','Set of 4','Set of 6'] : ['Small','Medium','Large','Standard','Premium']).map(option => (
                      <TouchableOpacity key={option} style={[styles.categoryButton, productVariantModels.includes(option) && styles.categorySelected]} onPress={() => setProductVariantModels(current => current.includes(option) ? current.filter(v => v !== option) : [...current, option])}>
                        <Text style={[styles.categoryText, productVariantModels.includes(option) && styles.categorySelectedText]}>{option}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              )}
              {productVariantColors.length > 0 && (
                <View style={{ marginTop: 14 }}>
                  <Text style={styles.label}>{tr('Sawirka midab kasta', 'Photo for each color')}</Text>
                  <Text style={styles.myShopHint}>{tr('Midab kasta hal mar u dooro sawir. Cabbirrada midabkaas dhammaantood way wadaagayaan sawirka.', 'Choose one photo per color. Every size of that color will use the same photo.')}</Text>
                  {productVariantColors.map(color => (
                    <View key={'color-photo-' + color} style={{ borderWidth: 1, borderColor: '#E7DDF1', borderRadius: 12, padding: 10, marginTop: 8 }}>
                      <Text style={{ color: '#302044', fontWeight: '800', marginBottom: 6 }}>{color}</Text>
                      {productImages.length > 0 ? (
                        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                          {productImages.map((uri, imageIndex) => {
                            const selected = productVariantColorImages[color] === uri;
                            return (
                              <TouchableOpacity key={color + '-photo-' + imageIndex} onPress={() => setProductVariantColorImages(current => ({ ...current, [color]: selected ? '' : uri }))} style={{ marginRight: 8, padding: 3, borderRadius: 10, borderWidth: selected ? 3 : 1, borderColor: selected ? '#6B4AA0' : '#E7DDF1' }}>
                                <Image source={{ uri }} style={{ width: 68, height: 68, borderRadius: 7 }} resizeMode="cover" />
                                <Text style={{ color: selected ? '#6B4AA0' : '#756B80', fontSize: 10, fontWeight: '800', textAlign: 'center' }}>{selected ? tr('La doortay', 'Selected') : tr('Dooro', 'Select')}</Text>
                              </TouchableOpacity>
                            );
                          })}
                        </ScrollView>
                      ) : <Text style={styles.myShopHint}>{tr('Marka hore ku dar sawirrada alaabta kore.', 'Add product photos above first.')}</Text>}
                    </View>
                  ))}
                </View>
              )}
              {getProductVariantLabels().length > 0 && (
                <View style={{ marginTop: 14 }}>
                  <Text style={styles.label}>{deliveryTr('Kaydka midab kasta iyo cabbir kasta', 'Stock for each color and size', 'Hisa kwa kila rangi na ukubwa', 'المخزون لكل لون ومقاس')}</Text>
                  <Text style={styles.myShopHint}>{deliveryTr('Qiimaha kore ayaa dhammaan xulashooyinka u shaqaynaya. Geli tirada kuu taalla xulasho kasta.', 'The main price applies to every option. Enter how many you have for each option.', 'Bei ya juu inatumika kwa chaguo zote. Weka idadi uliyo nayo kwa kila chaguo.', 'السعر الرئيسي ينطبق على جميع الخيارات. أدخل الكمية المتوفرة لكل خيار.')}</Text>
                  {getProductVariantLabels().map(label => (
                    <View key={label} style={{ borderWidth: 1, borderColor: '#E7DDF1', borderRadius: 12, padding: 10, marginTop: 8 }}>
                      <Text style={{ color: '#302044', fontWeight: '800', marginBottom: 6 }}>{label}</Text>
                      <Text style={styles.myShopHint}>{tr('Tirada kaydka', 'Available quantity')}</Text>
                      <TextInput value={productVariantDetails[label]?.stock ?? productStock} onChangeText={value => setProductVariantDetails(current => ({ ...current, [label]: { price: current[label]?.price ?? '', stock: value, image_url: current[label]?.image_url ?? '' } }))} keyboardType="number-pad" placeholder="0" style={styles.input} />
                      <TouchableOpacity onPress={() => setExpandedVariantPriceOptions(current => ({ ...current, [label]: !current[label] }))} style={{ paddingVertical: 9 }}>
                        <Text style={{ color: '#6B4AA0', fontWeight: '800' }}>{expandedVariantPriceOptions[label] ? '− ' : '+ '}{tr('Qiime ka duwan? (ikhtiyaari)', 'Different price? (optional)')}</Text>
                      </TouchableOpacity>
                      {expandedVariantPriceOptions[label] && (
                        <View>
                          <Text style={styles.myShopHint}>{tr('Buuxi oo keliya haddii xulashadani qiimo kale leedahay.', 'Only enter this if this option has a different price.')}</Text>
                          <TextInput value={productVariantDetails[label]?.price ?? ''} onChangeText={value => setProductVariantDetails(current => ({ ...current, [label]: { price: value, stock: current[label]?.stock ?? productStock, image_url: current[label]?.image_url ?? '' } }))} keyboardType="decimal-pad" placeholder={tr('Isticmaal qiimaha guud', 'Leave blank to use main price')} style={styles.input} />
                        </View>
                      )}
                    </View>
                  ))}
                </View>
              )}
            </View>
            {!!productSaveError && <Text style={[styles.errorText, { marginTop: 10, marginBottom: 10 }]}>{productSaveError}</Text>}
            <TouchableOpacity style={[styles.primaryButton, addingProduct && styles.disabledButton]} onPress={addProduct} disabled={addingProduct}>
              {addingProduct || productImageUploading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>{editingProductId ? tr("Kaydi isbeddelka", "Save Changes") : tr("Ku dar alaabta", "Add Product")}</Text>}
            </TouchableOpacity>
          </View>
          </>
          )}
        </>
      )}
    </View>
  );

  return (
    <View style={[styles.container, { backgroundColor: themePalette.page }]}>
      <StatusBar barStyle="dark-content" backgroundColor={themePalette.page} />
      <Modal visible={shopCountyModalOpen} transparent animationType="slide" onRequestClose={() => setShopCountyModalOpen(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(20,10,30,0.55)', justifyContent: 'flex-end' }}>
          <View style={{ backgroundColor: '#FFFFFF', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 18, maxHeight: '72%' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <View>
                <Text style={{ color: '#3D2D52', fontSize: 19, fontWeight: '900' }}>{deliveryTr('Dooro county-ga dukaanka', 'Choose shop county')}</Text>
                <Text style={{ color: '#81758D', fontSize: 12, marginTop: 3 }}>{deliveryTr('47-ka county ee Kenya', 'All 47 counties in Kenya')}</Text>
              </View>
              <TouchableOpacity onPress={() => setShopCountyModalOpen(false)} accessibilityLabel={tr('Xir', 'Close')} style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: '#F1ECF7', alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: '#5B3B7A', fontSize: 23, lineHeight: 26 }}>×</Text>
              </TouchableOpacity>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator>
              {kenyaCounties.map(county => (
                <TouchableOpacity key={county} onPress={() => { setShopCounty(county); setShopCountyModalOpen(false); }} style={{ padding: 13, borderRadius: 12, marginBottom: 7, backgroundColor: shopCounty === county ? '#F0E7FA' : '#FFFFFF', borderWidth: 1, borderColor: shopCounty === county ? '#6D28D9' : '#EEE7F3', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Text style={{ color: '#4D376B', fontSize: 14, fontWeight: '800' }}>{county}</Text>
                  {shopCounty === county ? <Text style={{ color: '#6D28D9', fontWeight: '900' }}>✓</Text> : null}
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal visible={discoveryCountyModalOpen} transparent animationType="slide" onRequestClose={() => setDiscoveryCountyModalOpen(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(20,10,30,0.55)', justifyContent: 'flex-end' }}>
          <View style={{ backgroundColor: '#FFFFFF', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 18, maxHeight: '72%' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <View>
                <Text style={{ color: '#3D2D52', fontSize: 19, fontWeight: '900' }}>{deliveryTr('Dooro county-ga Kenya', 'Choose a Kenya county')}</Text>
                <Text style={{ color: '#81758D', fontSize: 12, marginTop: 3 }}>{deliveryTr('Dooro hal county si aad u shaandhayso suuqa.', 'Select one county to filter the marketplace.')}</Text>
              </View>
              <TouchableOpacity onPress={() => setDiscoveryCountyModalOpen(false)} accessibilityLabel={tr('Xir', 'Close')} style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: '#F1ECF7', alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: '#5B3B7A', fontSize: 23, lineHeight: 26 }}>×</Text>
              </TouchableOpacity>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator>
              <TouchableOpacity onPress={() => { setSelectedDiscoveryCounty(''); setProductsPage(0); setProductsHasMore(true); setDiscoveryCountyModalOpen(false); void loadProducts(true, category, 'Kenya', ''); }} style={{ padding: 14, borderRadius: 12, marginBottom: 8, backgroundColor: !selectedDiscoveryCounty ? '#6D28D9' : '#F5F0FA', borderWidth: 1, borderColor: !selectedDiscoveryCounty ? '#6D28D9' : '#E7DDF0' }}>
                <Text style={{ color: !selectedDiscoveryCounty ? '#FFFFFF' : '#4D376B', fontSize: 14, fontWeight: '900' }}>{deliveryTr('Dhammaan counties', 'All counties')}</Text>
              </TouchableOpacity>
              {kenyaCounties.map(county => (
                <TouchableOpacity key={county} onPress={() => { setSelectedDiscoveryCounty(county); setProductsPage(0); setProductsHasMore(true); setDiscoveryCountyModalOpen(false); setScreen('county-shops'); void loadCountyShops(county); }} style={{ padding: 14, borderRadius: 12, marginBottom: 7, backgroundColor: selectedDiscoveryCounty === county ? '#F0E7FA' : '#FFFFFF', borderWidth: 1, borderColor: selectedDiscoveryCounty === county ? '#6D28D9' : '#EEE7F3', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Text style={{ color: '#4D376B', fontSize: 14, fontWeight: '800' }}>{county}</Text>
                  {selectedDiscoveryCounty === county ? <Text style={{ color: '#6D28D9', fontWeight: '900' }}>✓</Text> : null}
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal visible={productImageViewerOpen} transparent animationType="fade" onRequestClose={() => setProductImageViewerOpen(false)}>
        <View style={{ flex: 1, backgroundColor: '#08060B', justifyContent: 'center' }}>
          <TouchableOpacity onPress={() => setProductImageViewerOpen(false)} accessibilityRole="button" accessibilityLabel={tr('Xir sawirka', 'Close image')} style={{ position: 'absolute', top: Platform.OS === 'ios' ? 52 : 28, right: 20, zIndex: 2, width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: '#FFFFFF', fontSize: 30, lineHeight: 34 }}>×</Text>
          </TouchableOpacity>
          {selectedProduct && (selectedProduct.image_urls?.length ? selectedProduct.image_urls : (selectedProduct.image_url ? [selectedProduct.image_url] : [])).length > 0 ? (
            <Image source={{ uri: (selectedProduct.image_urls?.length ? selectedProduct.image_urls : [selectedProduct.image_url!])[productImageViewerIndex] }} style={{ width: '100%', height: '82%' }} resizeMode="contain" />
          ) : null}
          <View style={{ position: 'absolute', bottom: 34, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 26 }}>
            <TouchableOpacity disabled={productImageViewerIndex <= 0} onPress={() => setProductImageViewerIndex(index => Math.max(0, index - 1))} style={{ paddingHorizontal: 18, paddingVertical: 10, opacity: productImageViewerIndex <= 0 ? 0.3 : 1 }}><Text style={{ color: '#FFFFFF', fontSize: 28 }}>‹</Text></TouchableOpacity>
            <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '800' }}>{productImageViewerIndex + 1} / {selectedProduct ? (selectedProduct.image_urls?.length || (selectedProduct.image_url ? 1 : 0)) : 0}</Text>
            <TouchableOpacity disabled={!selectedProduct || productImageViewerIndex >= (selectedProduct.image_urls?.length || (selectedProduct.image_url ? 1 : 0)) - 1} onPress={() => setProductImageViewerIndex(index => Math.min((selectedProduct?.image_urls?.length || (selectedProduct?.image_url ? 1 : 0)) - 1, index + 1))} style={{ paddingHorizontal: 18, paddingVertical: 10, opacity: !selectedProduct || productImageViewerIndex >= (selectedProduct.image_urls?.length || (selectedProduct.image_url ? 1 : 0)) - 1 ? 0.3 : 1 }}><Text style={{ color: '#FFFFFF', fontSize: 28 }}>›</Text></TouchableOpacity>
          </View>
        </View>
      </Modal>

      <Modal visible={languagePickerOpen} transparent animationType="slide" onRequestClose={() => setLanguagePickerOpen(false)}>
        <View style={{ flex: 1, backgroundColor: "rgba(20,10,30,0.55)", justifyContent: "flex-end" }}>
          <View style={{ backgroundColor: "#FFFFFF", borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, maxHeight: "78%" }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
              <Text style={{ color: "#3D2D52", fontSize: 20, fontWeight: "900" }}>Choose language / Dooro luqadda</Text>
              <TouchableOpacity onPress={() => setLanguagePickerOpen(false)}><Text style={{ color: "#6B4AA0", fontSize: 22 }}>×</Text></TouchableOpacity>
            </View>
            <ScrollView>{IMSIYA_LANGUAGES.map(item => <TouchableOpacity key={item[0]} onPress={() => chooseLanguage(item[0])} style={{ flexDirection: "row", alignItems: "center", padding: 13, borderRadius: 12, marginBottom: 5, backgroundColor: language === item[0] ? "#F1EAF8" : "#FFFFFF", borderWidth: 1, borderColor: language === item[0] ? "#6B4AA0" : "#EEE7F3" }}><Text style={{ fontSize: 20, marginRight: 12 }}>{item[1]}</Text><Text style={{ flex: 1, color: "#3D2D52", fontSize: 15, fontWeight: "700" }}>{item[2]}</Text>{language === item[0] ? <Text style={{ color: "#6B4AA0" }}>✓</Text> : null}</TouchableOpacity>)}</ScrollView>
          </View>
        </View>
      </Modal>

      <Modal visible={accountDeletionModalOpen} transparent animationType="fade" onRequestClose={() => { if (!accountDeletionSubmitting) setAccountDeletionModalOpen(false); }}>
        <View style={{ flex: 1, backgroundColor: 'rgba(20,10,30,0.58)', justifyContent: 'center', padding: 22 }}>
          <View style={{ backgroundColor: '#FFFFFF', borderRadius: 20, padding: 22 }}>
            <Text style={{ color: '#3D2D52', fontSize: 19, fontWeight: '900', marginBottom: 10 }}>{tr('Codso tirtirka akoonka', 'Request account deletion')}</Text>
            <Text style={{ color: '#5F536A', fontSize: 14, lineHeight: 21, marginBottom: 18 }}>
              {accountDeletionMessage || tr('Codsigaaga waxaa dib u eegaya maamulka IMSIYA. Akoonkaagu wuu sii shaqaynayaa ilaa codsiga la dhammeeyo. Diiwaannada dalabyada iyo lacagaha waxaa laga yaabaa in loo hayo waajibaadka sharci iyo xisaab-celinta.', 'Your request will be reviewed by IMSIYA. Your account remains active until the request is completed. Order and payment records may be retained where required for legal and accounting purposes.')}
            </Text>
            {accountDeletionMessage ? (
              <TouchableOpacity style={[styles.primaryButton, { marginTop: 4 }]} onPress={() => setAccountDeletionModalOpen(false)}>
                <Text style={styles.buttonText}>{tr('Xir', 'Close')}</Text>
              </TouchableOpacity>
            ) : (
              <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10 }}>
                <TouchableOpacity disabled={accountDeletionSubmitting} style={{ paddingVertical: 13, paddingHorizontal: 15 }} onPress={() => setAccountDeletionModalOpen(false)}>
                  <Text style={{ color: '#766D82', fontWeight: '800' }}>{tr('Jooji', 'Cancel')}</Text>
                </TouchableOpacity>
                <TouchableOpacity disabled={accountDeletionSubmitting} style={[styles.primaryButton, { marginTop: 0, minWidth: 130, opacity: accountDeletionSubmitting ? 0.65 : 1 }]} onPress={submitAccountDeletionRequest}>
                  {accountDeletionSubmitting ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.buttonText}>{tr('Gudbi codsiga', 'Submit request')}</Text>}
                </TouchableOpacity>
              </View>
            )}
          </View>
        </View>
      </Modal>

      <View style={[styles.header, { backgroundColor: themePalette.header, borderBottomWidth: themeMode === 'white' ? 1 : 0, borderBottomColor: themePalette.border }]}>
        <TouchableOpacity
          onPress={() => setDiscoveryCountyModalOpen(true)}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel={deliveryTr('Fur Global Discovery', 'Open Global Discovery')}
          style={{ position: 'absolute', left: 12, bottom: 18, width: 46, height: 46, borderRadius: 0, backgroundColor: 'transparent', alignItems: 'center', justifyContent: 'center', zIndex: 5 }}
        >
          <Text style={{ color: themeMode === 'white' ? '#111111' : '#FFFFFF', fontSize: 36, fontWeight: '900', lineHeight: 42 }}>≡</Text>
        </TouchableOpacity>
        <View style={styles.headerCenterBrand}>
          <Text style={[styles.headerLogo, { color: themePalette.headerText }]}>IMSIYA</Text>
          <Text style={[styles.headerSubtitle, { color: '#D5A65B' }]}>{deliveryTr('Suuq qof walba', 'A marketplace for everyone', 'Soko la kila mtu', 'سوق للجميع')}</Text>
        </View>
        <TouchableOpacity style={[styles.headerCartButton, { width: 38 }]} onPress={() => setScreen('cart')} accessibilityLabel="Open cart">
          <Text style={styles.headerCartIcon}>🛒</Text>
        </TouchableOpacity>
      </View>
      <ScrollView
        style={[styles.content, { backgroundColor: themePalette.page }]}
        contentContainerStyle={styles.contentContainer}
        keyboardShouldPersistTaps="handled"
      >
        {screen === 'home' && renderHome()}
        {screen === 'product-search' && renderProductSearch()}
        {screen === 'subcategories' && renderSubcategories()}
        {screen === 'category-products' && renderCategoryProducts()}
        {screen === 'county-shops' && renderCountyShops()}
        {screen === 'cargo' && renderMarketplace('cargo')}
        {screen === 'jobs' && renderMarketplace('job')}
        {screen === 'cart' && renderCart()}
        {screen === 'shop' && renderShop()}
        {screen === 'advertisements' && renderAdvertisements()}
        {screen === 'admin' && isAdmin && renderAdmin()}
        {screen === 'profile' && renderProfile()}
        {screen === 'favorites' && renderFavorites()}
        {screen === 'orders' && renderOrderHistory()}
        {screen === 'seller-orders' && renderSellerOrders()}
        {screen === 'wallet' && session && myShop?.active === true && renderSellerWallet()}
        {screen === 'product' && renderProductDetails()}
        {screen === 'rewards' && renderRewards()}
      </ScrollView>

      <View style={[styles.bottomNav, { backgroundColor: themePalette.bottom, borderTopColor: themePalette.border, paddingBottom: Platform.OS === 'android' ? 12 : 14 }]}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Home"
          style={[styles.navItem, screen === 'home' && styles.navItemActive]}
          onPress={() => setScreen('home')}
          activeOpacity={0.75}
        >
          <Text style={[styles.navIcon, screen === 'home' && styles.navIconActive]}>⌂</Text>
          <Text style={[styles.navText, screen === 'home' && styles.navTextActive]}>Home</Text>
        </TouchableOpacity>

        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Cart"
          style={[styles.navItem, screen === 'cart' && styles.navItemActive]}
          onPress={() => setScreen('cart')}
          activeOpacity={0.75}
        >
          <View style={styles.navCartIconWrap}>
            <View style={styles.navCartGlyph}>
              <View style={[styles.navCartHandle]} />
              <View style={[styles.navCartBasket]} />
              <View style={styles.navCartWheels}>
                <View style={[styles.navCartWheel]} />
                <View style={styles.navCartWheel} />
              </View>
            </View>
            {cart.reduce((sum, item) => sum + item.quantity, 0) > 0 && (
              <View style={styles.navCartBadge}>
                <Text style={styles.navCartBadgeText}>
                  {cart.reduce((sum, item) => sum + item.quantity, 0)}
                </Text>
              </View>
            )}
          </View>
          <Text style={[styles.navText, screen === 'cart' && styles.navTextActive]}>Cart</Text>
        </TouchableOpacity>

        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Shops"
          style={[styles.navItem, screen === 'shop' && styles.navItemActive]}
          onPress={() => setScreen('shop')}
          activeOpacity={0.75}
        >
          <Text style={[styles.navIcon, screen === 'shop' && styles.navIconActive]}>▤</Text>
          <Text style={[styles.navText, screen === 'shop' && styles.navTextActive]}>Shops</Text>
        </TouchableOpacity>

        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Profile"
          style={[styles.navItem, screen === 'profile' && styles.navItemActive]}
          onPress={() => setScreen('profile')}
          activeOpacity={0.75}
        >
          <Text style={[styles.navIcon, screen === 'profile' && styles.navIconActive]}>◉</Text>
          <Text style={[styles.navText, screen === 'profile' && styles.navTextActive]}>Profile</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaView
      style={{
        flex: 1,
        backgroundColor: '#F8F6FB',
        // Keep the app below Android's status bar and above its navigation buttons.
        paddingTop: Platform.OS === 'android' ? 32 : 0,
        paddingBottom: Platform.OS === 'android' ? 36 : 0,
      }}
    >
      <AppContent />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8F6FB',
  },
  authContainer: {
    flex: 1,
    backgroundColor: '#FAF8FC',
    justifyContent: 'center',
    padding: 24,
  },
  logo: {
    fontSize: 34,
    fontWeight: 'bold',
    color: '#4D376B',
    textAlign: 'center',
    marginBottom: 8,
  },
  authSubtitle: {
    textAlign: 'center',
    color: '#766D82',
    marginBottom: 30,
    fontSize: 15,
  },
  input: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E4DCEB',
    borderRadius: 14,
    paddingVertical: 16,
    paddingHorizontal: 15,
    minHeight: 52,
    marginBottom: 15,
    color: '#30283A',
    fontSize: 16,
  },
  multilineInput: {
    minHeight: 90,
    textAlignVertical: 'top',
  },
  primaryButton: {
    backgroundColor: '#6B4AA0',
    paddingVertical: 17,
    paddingHorizontal: 18,
    minHeight: 54,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
    marginBottom: 12,
    elevation: 2,
  },
  buttonText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 17,
    letterSpacing: 0.2,
  },
  disabledButton: {
    opacity: 0.5,
  },
  authPage: { paddingTop: 12, paddingBottom: 26 },
  authBrand: { alignItems: 'center', paddingVertical: 24 },
  authBrandIcon: { fontSize: 54, marginBottom: 2 },
  authBrandName: { color: '#4D376B', fontSize: 36, fontWeight: '900', letterSpacing: 1.2 },
  authBrandTagline: { color: '#D5A65B', fontSize: 14, fontWeight: '800', fontStyle: 'italic', marginTop: 1 },
  authCard: { backgroundColor: '#FFFFFF', borderRadius: 24, padding: 18, borderWidth: 1, borderColor: '#E9E2F1', elevation: 3 },
  authTabs: { flexDirection: 'row', backgroundColor: '#F1EAF8', borderRadius: 18, padding: 4, marginBottom: 22 },
  authTab: { flex: 1, minHeight: 43, alignItems: 'center', justifyContent: 'center', borderRadius: 14 },
  authTabActive: { backgroundColor: '#6B4AA0', elevation: 2 },
  authTabText: { color: '#3D2D52', fontSize: 14, fontWeight: '800' },
  authTabTextActive: { color: '#FFFFFF' },
  authHeading: { color: '#3D2D52', fontSize: 22, fontWeight: '900', textAlign: 'center', marginBottom: 5 },
  authDescription: { color: '#81778C', fontSize: 13, textAlign: 'center', marginBottom: 20 },
  authMessage: { color: '#B3261E', backgroundColor: '#FFF0EF', borderRadius: 12, padding: 11, marginBottom: 12, fontSize: 13, lineHeight: 19 },
  authInputWrap: { minHeight: 52, flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E4DCEC', borderRadius: 15, paddingHorizontal: 13, marginBottom: 13 },
  authInputIcon: { width: 27, color: '#6B4AA0', fontSize: 17, textAlign: 'center', marginRight: 8 },
  authInput: { flex: 1, minHeight: 50, color: '#30283A', fontSize: 15, paddingVertical: 8 },
  authPasswordToggle: { minWidth: 40, minHeight: 42, alignItems: 'center', justifyContent: 'center', marginLeft: 5 },
  authPasswordToggleText: { color: '#6B4AA0', fontSize: 19 },
  authForgot: { alignSelf: 'flex-end', paddingVertical: 5, paddingHorizontal: 2 },
  authForgotText: { color: '#6B4AA0', fontWeight: '800', fontSize: 12 },
  authSubmit: { backgroundColor: '#6B4AA0', minHeight: 54, borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginTop: 13, marginBottom: 14, elevation: 2 },
  authOrRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 },
  authOrLine: { flex: 1, height: 1, backgroundColor: '#DCCFEA' },
  authOrText: { color: '#7A1BB1', fontSize: 13, fontWeight: '800' },
  googleAuthButton: { minHeight: 54, borderRadius: 15, borderWidth: 1, borderColor: '#DADCE0', backgroundColor: '#FFFFFF', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 13, marginBottom: 16, elevation: 0 },
  googleLogoMark: { width: 27, height: 27, borderRadius: 14, borderWidth: 3, borderTopColor: '#EA4335', borderRightColor: '#FBBC05', borderBottomColor: '#34A853', borderLeftColor: '#4285F4', alignItems: 'center', justifyContent: 'center' },
  googleLogo: { color: '#4285F4', fontSize: 15, fontWeight: '900', lineHeight: 18 },
  googleAuthText: { color: '#30283A', fontSize: 15, fontWeight: '800' },
  authBottomText: { color: '#766D82', textAlign: 'center', fontSize: 13, marginTop: 3 },
  authBottomLink: { color: '#6B4AA0', fontWeight: '900' },
  authSwitch: {
    padding: 12,
    alignItems: 'center',
  },
  authSwitchText: {
    color: '#4D376B',
    fontWeight: '600',
  },
  header: {
    backgroundColor: '#4D078C',
    paddingHorizontal: 22,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 0) + 8 : 18,
    paddingBottom: 14,
    minHeight: 96,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    direction: 'ltr',
  },
  headerMenuButton: { width: 46, height: 48, alignItems: 'flex-start', justifyContent: 'center' },
  headerMenuIcon: { color: '#FFFFFF', fontSize: 34, fontWeight: '500' },
  headerCenterBrand: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  headerCartButton: { width: 46, height: 48, alignItems: 'flex-end', justifyContent: 'center' },
  headerCartIcon: { color: '#FFFFFF', fontSize: 31 },
  headerLogo: { color: '#FFFFFF', fontSize: 31, fontWeight: '900', letterSpacing: 1.5 },
  headerSubtitle: { fontSize: 14, color: '#FFC34D', fontWeight: '800', fontStyle: 'italic', letterSpacing: 0.2, textAlign: 'center' },
  logoutText: {
    color: '#D5A65B',
    fontWeight: 'bold',
  },
  content: {
    flex: 1,
  },
  contentContainer: {
    padding: 14,
    paddingBottom: 44,
  },
  hero: {
    backgroundColor: '#EEE7F7',
    borderRadius: 22,
    padding: 22,
    marginBottom: 20,
    borderLeftWidth: 5,
    borderLeftColor: '#B59ACF',
    elevation: 3,
  },
  heroTitle: {
    fontSize: 22,
    color: '#4D376B',
    fontWeight: 'bold',
    marginBottom: 8,
  },
  heroText: {
    color: '#75658B',
    fontSize: 14,
    lineHeight: 21,
  },
  searchInput: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E9E2F1',
    marginBottom: 14,
    color: '#30283A',
  },
  categoryScroll: {
    marginBottom: 18,
  },
  categoryButton: {
    backgroundColor: '#F1EAF8',
    paddingHorizontal: 15,
    paddingVertical: 10,
    borderRadius: 20,
    marginRight: 8,
    marginBottom: 8,
  },
  categoryCompactButton: {
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 14,
    marginRight: 0,
    marginBottom: 0,
  },
  categorySelected: {
    backgroundColor: '#6B4AA0',
  },
  categoryText: {
    color: '#75658B',
    fontWeight: '600',
    fontSize: 12,
  },
  categorySelectedText: {
    color: '#FFFFFF',
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  sectionTitle: {
    color: '#3D2D52',
    fontWeight: '800',
    fontSize: 20,
    letterSpacing: 0.1,
    marginBottom: 5,
  },
  refreshText: {
    color: '#4D376B',
    fontWeight: 'bold',
  },
  refreshButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F1EAF8',
    borderWidth: 1,
    borderColor: '#E4DCEC',
    borderRadius: 18,
    paddingHorizontal: 13,
    paddingVertical: 9,
    gap: 6,
    minHeight: 38,
  },
  refreshWideButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F7F4FA',
    borderWidth: 1,
    borderColor: '#E4DCEC',
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 15,
    marginBottom: 14,
    gap: 8,
  },
  refreshIcon: {
    color: '#4D376B',
    fontSize: 20,
    fontWeight: '800',
    lineHeight: 21,
  },
  refreshButtonText: {
    color: '#4D376B',
    fontWeight: '800',
    fontSize: 13,
  },
  productGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  favoriteToggle: { alignSelf: 'flex-end', paddingHorizontal: 5, paddingVertical: 1 },
  favoriteToggleText: { color: '#D5A65B', fontSize: 22, fontWeight: 'bold' },
  profileAction: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E9E2F1', borderRadius: 18, padding: 16, marginBottom: 10 },
  profileActionText: { color: '#4D376B', fontWeight: '800', fontSize: 16 },
  productCard: {
    width: '31.8%', backgroundColor: '#FFFFFF', borderRadius: 10, padding: 6, marginBottom: 9,
    borderWidth: 1, borderColor: '#E9E2F1', elevation: 1,
  },
  productPriceRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 3 },
  productCartIconButton: { width: 31, height: 31, borderRadius: 16, backgroundColor: '#5B13B8', alignItems: 'center', justifyContent: 'center', marginLeft: 3 },
  productCartIconText: { color: '#FFFFFF', fontSize: 15 },
  productImage: {
    width: '100%',
    height: 112,
    borderRadius: 7,
    backgroundColor: '#F3EDF8',
  },
  imagePlaceholder: {
    height: 112,
    borderRadius: 10,
    backgroundColor: '#F3EDF8',
    justifyContent: 'center',
    alignItems: 'center',
  },
  placeholderText: {
    fontSize: 28,
  },
  productShopName: { color: '#81778C', fontSize: 11, fontWeight: '700', marginTop: 3, marginBottom: 2 },
  productName: {
    color: '#30283A',
    fontWeight: '800',
    fontSize: 11,
    lineHeight: 14,
    marginTop: 4,
  },
  productCategory: {
    color: '#756B80',
    fontSize: 10,
    fontWeight: '500',
    marginTop: 2,
  },
  productPrice: {
    color: '#4D376B',
    fontWeight: '800',
    fontSize: 11,
    marginTop: 4,
  },
  stockText: {
    color: '#766D82',
    fontSize: 9,
    lineHeight: 12,
    marginTop: 2,
  },
  emptyText: {
    color: '#766D82',
    textAlign: 'center',
    padding: 25,
  },
  errorText: {
    color: '#B3261E',
    padding: 12,
  },
  cartItem: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E9E2F1',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cartProductImageWrap: {
    width: 76, height: 76, borderRadius: 12, overflow: 'hidden',
    backgroundColor: '#F5F1F8', marginRight: 12,
  },
  cartProductImage: { width: '100%', height: '100%' },
  cartProductImagePlaceholder: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  cartInfo: { flex: 1, minWidth: 0 },
  cartShopName: { color: '#766D82', fontSize: 11, marginTop: 2, marginBottom: 2 },
  quantityControls: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 8,
  },
  quantityButton: {
    backgroundColor: '#F1EAF8',
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  quantityButtonText: {
    color: '#3D2D52',
    fontSize: 20,
    fontWeight: 'bold',
  },
  quantityText: {
    color: '#30283A',
    fontWeight: 'bold',
    paddingHorizontal: 12,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 18,
  },
  totalLabel: {
    fontSize: 17,
    fontWeight: 'bold',
    color: '#3D2D52',
  },
  totalAmount: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#4D376B',
  },
  productDetailsButton: {
    backgroundColor: '#F7F4FA',
    borderWidth: 1,
    borderColor: '#E4DCEC',
    paddingVertical: 5,
    paddingHorizontal: 8,
    minHeight: 29,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 7,
  },
  productDetailsButtonText: {
    color: '#4D376B',
    fontWeight: '800',
    fontSize: 12,
  },
  productAddButton: {
    backgroundColor: '#6B4AA0',
    paddingVertical: 7,
    paddingHorizontal: 10,
    minHeight: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
    marginBottom: 6,
    elevation: 2,
  },
  productAddButtonText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 13,
    letterSpacing: 0.1,
  },
  secondaryButton: {
    backgroundColor: '#F7F4FA',
    borderWidth: 1,
    borderColor: '#E4DCEC',
    paddingVertical: 15,
    paddingHorizontal: 16,
    minHeight: 50,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryButtonText: {
    color: '#4D376B',
    fontWeight: '800',
    fontSize: 15,
    letterSpacing: 0.1,
  },
  label: {
    color: '#3D2D52',
    fontWeight: '700',
    fontSize: 15,
    marginBottom: 8,
    marginTop: 10,
  },
  shopStatusCard: {
    backgroundColor: '#FFFFFF',
    padding: 16,
    borderRadius: 14,
    marginTop: 15,
    borderWidth: 1,
    borderColor: '#E9E2F1',
  },
  shopStatusTitle: {
    fontSize: 19,
    fontWeight: '800',
    color: '#3D2D52',
    marginBottom: 9,
  },
  shopStatusText: {
    color: '#766D82',
    fontSize: 14,
    lineHeight: 21,
    marginBottom: 7,
  },
  divider: {
    height: 1,
    backgroundColor: '#E9E2F1',
    marginVertical: 24,
  },
  categoryChoices: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: 10,
  },
  bottomNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-evenly',
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E9E2F1',
    borderBottomLeftRadius: 18,
    borderBottomRightRadius: 18,
    paddingTop: 8,
    paddingBottom: Platform.OS === 'android' ? 8 : 10,
    paddingHorizontal: 5,
    shadowColor: '#65458F',
    shadowOffset: { width: 0, height: -3 },
    shadowOpacity: 0.12,
    shadowRadius: 9,
    elevation: 12,
    width: '100%',
  },
  navItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 0,
    minHeight: 62,
    paddingHorizontal: 3,
    paddingVertical: 7,
    borderRadius: 14,
  },
  navItemActive: {
    backgroundColor: '#EEE7F7',
  },
  navIcon: {
    color: '#7655A8',
    fontSize: 25,
    lineHeight: 29,
    fontWeight: '700',
    textAlign: 'center',
  },
  navIconActive: {
    color: '#65458F',
  },
  navText: {
    color: '#7655A8',
    fontSize: 11,
    lineHeight: 15,
    includeFontPadding: false,
    fontWeight: '700',
    marginTop: 3,
  },
  navTextActive: {
    color: '#4D376B',
    fontWeight: '900',
  },
  navCartIconWrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 30,
    height: 30,
  },
  navCartGlyph: {
    width: 27,
    height: 25,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navCartHandle: {
    position: 'absolute',
    width: 7,
    height: 2,
    backgroundColor: '#7655A8',
    left: 0,
    top: 5,
    transform: [{ rotate: '55deg' }],
  },
  navCartBasket: {
    width: 19,
    height: 11,
    borderWidth: 2,
    borderColor: '#7655A8',
    borderTopWidth: 1.5,
    borderRadius: 2,
    transform: [{ skewX: '-10deg' }],
    marginTop: 1,
  },
  navCartWheels: {
    flexDirection: 'row',
    width: 15,
    justifyContent: 'space-between',
    marginLeft: 3,
    marginTop: 2,
  },
  navCartWheel: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#7655A8',
  },
  navCartBadge: {
    position: 'absolute',
    top: -5,
    right: -10,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    backgroundColor: '#E53935',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 1,
    borderColor: '#FFFFFF',
  },
  navCartBadgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '900',
    lineHeight: 12,
  },

  headerMenuButton: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  headerMenuIcon: { color: '#FFFFFF', fontSize: 31, fontWeight: '700' },
  headerBrand: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  headerCartButton: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', position: 'relative' },
  headerCartIcon: { color: '#FFFFFF', fontSize: 29 },
  cartBadge: { position: 'absolute', top: 0, right: 0, minWidth: 17, height: 17, borderRadius: 9, backgroundColor: '#FF8A00', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 },
  cartBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '900' },
  homeSearchWrap: { backgroundColor: 'transparent', marginTop: 0, marginHorizontal: 0, paddingHorizontal: 0, paddingTop: 0, paddingBottom: 0, marginBottom: 16 },
  homeSearchPill: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 22, paddingHorizontal: 14, minHeight: 58, elevation: 1, borderWidth: 1, borderColor: '#E9E2F1' },
  homeSearchInput: { flex: 1, minHeight: 46, paddingVertical: 9, marginBottom: 0, fontSize: 14 },
  searchGlyph: { color: '#4D078C', fontSize: 25, marginRight: 8 },
  searchFilter: { width: 42, height: 42, borderRadius: 13, backgroundColor: '#F3EAF9', alignItems: 'center', justifyContent: 'center' },
  searchFilterText: { color: '#4D078C', fontSize: 22, fontWeight: '800' },
  promoBanner: { height: 210, minHeight: 210, borderRadius: 24, backgroundColor: '#4D078C', paddingHorizontal: 0, paddingVertical: 0, marginBottom: 20, flexDirection: 'row', overflow: 'hidden', alignItems: 'center', elevation: 4, borderWidth: 0 },
  promoBackgroundImage: { position: 'absolute', width: '88.5%', height: '83%', top: 0, left: 0 },
  promoImageShade: { position: 'absolute', width: '88.5%', height: '83%', top: 0, left: 0, backgroundColor: 'rgba(45, 8, 79, 0.04)' },
  promoDots: { position: 'absolute', bottom: 12, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 9 },
  promoDot: { width: 8, height: 8, borderRadius: 5, backgroundColor: 'rgba(255,255,255,0.65)' },
  promoDotActive: { width: 20, backgroundColor: '#FFFFFF' },
  promoCopy: { flex: 1, minWidth: 0, zIndex: 2, paddingRight: 4 },
  promoEyebrow: { color: '#FFC34D', fontSize: 10, fontWeight: '900', letterSpacing: 1.5, marginBottom: 8 },
  promoTitle: { color: '#FFFFFF', fontSize: 27, lineHeight: 31, fontWeight: '900', marginBottom: 13, letterSpacing: 0, maxWidth: 235 },
  promoSubtitle: { color: '#FFFFFF', fontSize: 12, lineHeight: 16, fontWeight: '700', marginBottom: 8 },
  promoButton: { alignSelf: 'flex-start', backgroundColor: '#5B13B8', borderRadius: 24, paddingVertical: 11, paddingHorizontal: 18, borderWidth: 1, borderColor: 'rgba(255,255,255,0.5)' },
  promoButtonText: { color: '#FFFFFF', fontWeight: '900', fontSize: 13 },
  promoArt: { width: 108, height: 108, borderRadius: 54, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', marginLeft: 5, zIndex: 1, overflow: 'hidden', padding: 6 },
  promoCakeSlice: { fontSize: 68 },
  promoOrb: { position: 'absolute', width: 170, height: 170, borderRadius: 85, backgroundColor: '#FFA000', right: -70, top: -105, opacity: 1 },
  seeAllText: { color: '#6B4AA0', fontSize: 12, fontWeight: '900' },
  homeCategoryGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginBottom: 18, rowGap: 9, columnGap: 0 },
  homeCategoryGridTight: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginBottom: 18, rowGap: 9, columnGap: 0 },
  homeCategoryCard: { width: '23.5%', minHeight: 94, borderRadius: 17, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#F1E5F5', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, paddingVertical: 8, elevation: 1 },
  homeCategoryCardCompact: { width: '31.8%', minHeight: 92, borderRadius: 6, paddingHorizontal: 3, paddingVertical: 4 },
  homeCategoryImageSmall: { width: 54, height: 54, borderRadius: 4, marginBottom: 3, backgroundColor: '#F3EDF8' },
  homeCategoryActive: { borderColor: '#6B4AA0', backgroundColor: '#F1EAF8' },
  homeCategoryIcon: { fontSize: 32, marginBottom: 4 },
  homeCategoryAllIcon: { color: '#79009B', fontSize: 37, fontWeight: '800' },
  homeCategoryName: { color: '#30283A', fontSize: 10, fontWeight: '800', textAlign: 'center', lineHeight: 12 },
  homeCategoryNameActive: { color: '#6B4AA0' },
  productSectionTools: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 8 },
  featuredProductList: { paddingBottom: 6, paddingRight: 4 },
  featuredProductCard: { width: '48.5%', minHeight: 164, position: 'relative', marginRight: 0, marginBottom: 9, padding: 7, borderRadius: 16, borderColor: '#E7DDF0', backgroundColor: '#FFFFFF', elevation: 2, shadowColor: '#4D376B', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.08, shadowRadius: 3 },
  featuredProductImage: { height: 118, borderRadius: 11 },
  featuredProductName: { fontSize: 13, lineHeight: 16, marginTop: 3, minHeight: 20 },
  featuredProductShopName: { fontSize: 10, lineHeight: 13, marginTop: 0, marginBottom: 0 },
  featuredFavoriteToggle: { position: 'absolute', right: 6, bottom: 35, alignSelf: 'flex-end', paddingHorizontal: 3, paddingVertical: 0 },
  featuredFavoriteToggleText: { fontSize: 15, lineHeight: 17 },
  featuredProductPriceRow: { marginTop: 6, alignItems: 'center' },
  featuredProductPrice: { fontSize: 10, lineHeight: 12, flex: 1, marginTop: 0 },
  featuredProductCartIconButton: { width: 25, height: 25, borderRadius: 13, marginLeft: 2 },


  myShopScreen: { paddingBottom: 24 },
  myShopHeader: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#4D376B', borderRadius: 22, padding: 18, marginBottom: 18, borderLeftWidth: 5, borderLeftColor: '#D5A65B', elevation: 3 },
  myShopHeaderIcon: { width: 54, height: 54, borderRadius: 18, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', marginRight: 13 },
  myShopHeaderEmoji: { fontSize: 28 },
  myShopHeaderCopy: { flex: 1 },
  myShopEyebrow: { color: '#D5A65B', fontSize: 13, fontWeight: '900', letterSpacing: 1.5, marginBottom: 4 },
  myShopTitle: { color: '#FFFFFF', fontSize: 27, fontWeight: '900', marginBottom: 4 },
  myShopSubtitle: { color: '#F1EAF8', fontSize: 16, lineHeight: 24 },
  myShopPanel: { backgroundColor: '#FFFFFF', borderRadius: 20, borderWidth: 1, borderColor: '#E9E2F1', padding: 16, marginBottom: 18, elevation: 1 },
  myShopSectionHeading: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  myShopSectionIcon: { fontSize: 23, marginRight: 11, color: '#D5A65B' },
  myShopSectionTitle: { color: '#3D2D52', fontSize: 21, fontWeight: '900', marginBottom: 3 },
  myShopHint: { color: '#81778C', fontSize: 15, lineHeight: 22 },
  myShopLoading: { alignItems: 'center', padding: 28 },
  myShopStatusPanel: { backgroundColor: '#3D2D52', borderRadius: 21, padding: 18, marginBottom: 22, elevation: 3 },
  myShopStatusTop: { flexDirection: 'row', alignItems: 'center', marginBottom: 18 },
  myShopStatusName: { color: '#FFFFFF', fontSize: 23, fontWeight: '900', marginTop: 2 },
  myShopStatusPill: { paddingHorizontal: 11, paddingVertical: 7, borderRadius: 20, marginLeft: 8 },
  myShopStatusOpen: { backgroundColor: '#DDF7E8' },
  myShopStatusPending: { backgroundColor: '#FFF0D9' },
  myShopStatusPillText: { fontSize: 13, fontWeight: '900' },
  myShopStatusOpenText: { color: '#167343' },
  myShopStatusPendingText: { color: '#9A5A13' },
  myShopSubscription: { color: '#FFFFFF', fontSize: 27, fontWeight: '900', marginTop: 4, marginBottom: 8 },
  myShopSubscriptionPeriod: { color: '#E8DFF0', fontSize: 16, fontWeight: '600' },
  myShopOutlineButton: { backgroundColor: '#F5F1F9', borderWidth: 1, borderColor: '#E4DCEB', borderRadius: 14, paddingVertical: 13, paddingHorizontal: 15, alignItems: 'center', justifyContent: 'center', marginTop: 10, marginBottom: 8, minHeight: 48 },
  myShopOutlineButtonText: { color: '#4D376B', fontSize: 16, fontWeight: '800' },
  myShopSectionBar: { flexDirection: 'row', alignItems: 'center', marginTop: 9, marginBottom: 11, paddingHorizontal: 2 },
  myShopActionButton: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E9E2F1', padding: 15, marginBottom: 20 },
  myShopActionIcon: { fontSize: 22, marginRight: 12 },
  myShopActionText: { color: '#4D376B', fontSize: 18, fontWeight: '800', flex: 1 },
  myShopActionArrow: { color: '#D5A65B', fontSize: 27, fontWeight: '700' },
  myShopEmpty: { alignItems: 'center', backgroundColor: '#F7F4FA', borderWidth: 1, borderColor: '#E9E2F1', borderRadius: 18, padding: 23, marginBottom: 18 },
  myShopEmptyIcon: { fontSize: 34, marginBottom: 8 },
  myShopEmptyTitle: { color: '#3D2D52', fontSize: 19, fontWeight: '900', marginBottom: 5 },
  myShopProductCard: { flexDirection: 'row', backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E9E2F1', borderRadius: 17, padding: 11, marginBottom: 11, elevation: 1 },
  myShopProductImage: { width: 104, height: 112, borderRadius: 12, backgroundColor: '#F3EDF8', marginRight: 12 },
  myShopProductPlaceholder: { width: 104, height: 112, borderRadius: 12, backgroundColor: '#F3EDF8', alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  myShopProductInfo: { flex: 1, justifyContent: 'center' },
  myShopProductName: { color: '#30283A', fontSize: 18, fontWeight: '900', marginBottom: 4 },
  myShopProductPrice: { color: '#4D376B', fontSize: 19, fontWeight: '900', marginBottom: 3 },
  myShopProductActions: { flexDirection: 'row', gap: 8, marginTop: 9 },
  myShopEditButton: { flex: 1, backgroundColor: '#F1EAF8', borderRadius: 10, paddingVertical: 9, alignItems: 'center' },
  myShopEditText: { color: '#4D376B', fontSize: 15, fontWeight: '900' },
  myShopDeleteButton: { flex: 1, backgroundColor: '#FFF1F0', borderRadius: 10, paddingVertical: 9, alignItems: 'center' },
  myShopDeleteText: { color: '#B3261E', fontSize: 15, fontWeight: '900' },
  myShopCancelEdit: { alignSelf: 'flex-start', backgroundColor: '#F5F1F9', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, marginBottom: 5 },
  myShopImagePreview: { width: '100%', height: 185, borderRadius: 14, marginVertical: 10, backgroundColor: '#F3EDF8' },
  walletScreen: { paddingBottom: 28 },
  walletTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  walletEyebrow: { color: '#D5A65B', fontSize: 10, fontWeight: '800', letterSpacing: 1.5, marginBottom: 4 },
  walletBackButton: { backgroundColor: '#F1EAF8', paddingHorizontal: 12, paddingVertical: 9, borderRadius: 18 },
  walletBackText: { color: '#4D376B', fontSize: 12, fontWeight: '700' },
  walletHero: { backgroundColor: '#3D2D52', borderRadius: 24, padding: 21, marginBottom: 24, elevation: 5 },
  walletHeroTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  walletHeroLabel: { color: '#E8DFF0', fontSize: 11, fontWeight: '800', letterSpacing: 1.2 },
  walletCoin: { color: '#D5A65B', fontSize: 24, fontWeight: 'bold' },
  walletBalance: { color: '#FFFFFF', fontSize: 34, fontWeight: '800', marginTop: 13, marginBottom: 6 },
  walletHeroNote: { color: '#F1EAF8', fontSize: 13, marginBottom: 5 },
  walletUpdated: { color: '#B8ADC5', fontSize: 10, marginTop: 7 },
  walletRefreshButton: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E9E2F1', paddingHorizontal: 15, paddingVertical: 10, borderRadius: 18, marginTop: 17, elevation: 1 },
  walletRefreshIcon: { color: '#D5A65B', fontSize: 19, fontWeight: '900' },
  walletRefreshText: { color: '#4D376B', fontWeight: '800', fontSize: 12 },
  walletSection: { marginBottom: 22 },
  walletSectionHeading: { marginBottom: 12 },
  walletSectionTitle: { color: '#3D2D52', fontWeight: '800', fontSize: 18, marginBottom: 5 },
  walletSectionCaption: { color: '#81778C', fontSize: 12 },
  walletEmptyCard: { backgroundColor: '#F5F1F9', borderRadius: 18, padding: 22, alignItems: 'center', borderWidth: 1, borderColor: '#E9E2F1' },
  walletEmptyIcon: { color: '#D5A65B', fontSize: 27, marginBottom: 8 },
  walletEmptyTitle: { color: '#3D2D52', fontSize: 14, fontWeight: '800', marginBottom: 5 },
  walletMuted: { color: '#81778C', fontSize: 12, lineHeight: 18 },
  walletTransaction: { backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E9E2F1', padding: 14, marginBottom: 9, flexDirection: 'row', alignItems: 'center' },
  walletTransactionIcon: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#F1EAF8', alignItems: 'center', justifyContent: 'center', marginRight: 11 },
  walletTransactionIconText: { color: '#4D376B', fontSize: 20, fontWeight: '800' },
  walletTransactionInfo: { flex: 1 },
  walletTransactionTitle: { color: '#3D2D52', fontSize: 13, fontWeight: '800', marginBottom: 3 },
  walletDate: { color: '#91869B', fontSize: 10, marginTop: 5 },
  walletTransactionAmount: { color: '#4D376B', fontSize: 13, fontWeight: '800', marginLeft: 8 },
  walletPayoutCard: { backgroundColor: '#FFFFFF', borderRadius: 22, padding: 18, borderWidth: 1, borderColor: '#E9E2F1', marginBottom: 23, elevation: 2 },
  walletFieldLabel: { color: '#3D2D52', fontSize: 12, fontWeight: '800', marginTop: 15, marginBottom: 7 },
  walletInput: { borderColor: '#E4DCEC', borderRadius: 13, marginBottom: 2, backgroundColor: '#FAF8FC' },
  walletMethodSelected: { flexDirection: 'row', alignItems: 'center', padding: 12, backgroundColor: '#F5F1F9', borderRadius: 15, borderWidth: 1, borderColor: '#E4DCEC' },
  walletMethodIcon: { width: 35, height: 35, borderRadius: 18, backgroundColor: '#4D376B', alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  walletMethodIconText: { color: '#FFFFFF', fontWeight: '900', fontSize: 16 },
  walletMethodInfo: { flex: 1 },
  walletMethodTitle: { color: '#3D2D52', fontWeight: '800', fontSize: 13, marginBottom: 2 },
  walletMethodCheck: { color: '#D5A65B', fontSize: 18, fontWeight: '900', marginLeft: 8 },
  walletComingSoon: { backgroundColor: '#FFF9F1', borderColor: '#EEDFC8', borderWidth: 1, borderRadius: 14, padding: 12, marginTop: 15 },
  walletComingTitle: { color: '#9A5A13', fontWeight: '800', fontSize: 12, marginBottom: 4 },
  walletSubmitButton: { backgroundColor: '#D5A65B', paddingVertical: 15, borderRadius: 15, alignItems: 'center', marginTop: 18 },
  walletSubmitText: { color: '#3D2D52', fontWeight: '900', fontSize: 14 },
  walletStatusDot: { color: '#D5A65B', fontSize: 15, marginLeft: 12 },
  checkoutPaymentCard: { backgroundColor: '#FFFFFF', borderRadius: 20, borderWidth: 1, borderColor: '#E9E2F1', padding: 16, marginTop: 18, marginBottom: 12 },
  checkoutSectionTitle: { color: '#241B2B', fontSize: 18, fontWeight: '900', marginBottom: 13 },
  checkoutMpesaRow: { flexDirection: 'row', alignItems: 'center', borderWidth: 1.5, borderColor: '#D8C4EA', borderRadius: 15, padding: 12, backgroundColor: '#FFFFFF' },
  checkoutMpesaMark: { width: 42, height: 42, borderRadius: 11, alignItems: 'center', justifyContent: 'center', marginRight: 12, backgroundColor: '#F2F7FF' },
  checkoutMpesaP: { color: '#003087', fontSize: 31, fontWeight: '900', fontStyle: 'italic' },
  checkoutMpesaInfo: { flex: 1 },
  checkoutMpesaTitle: { color: '#24202A', fontSize: 16, fontWeight: '900' },
  checkoutMpesaSubtitle: { color: '#766B80', fontSize: 12, marginTop: 3 },
  checkoutSelected: { color: '#6B4AA0', fontSize: 22, fontWeight: '900', marginHorizontal: 5 },
  checkoutSecurityNote: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#F0EDFF', borderRadius: 14, padding: 13, marginTop: 13 },
  checkoutShield: { color: '#1689D5', fontSize: 24, fontWeight: '900', marginRight: 11 },
  checkoutSecurityText: { color: '#31264A', fontSize: 13, fontWeight: '700', flex: 1, lineHeight: 19 },
  checkoutMpesaButton: { backgroundColor: '#6B4AA0', borderRadius: 16, paddingVertical: 16, alignItems: 'center', justifyContent: 'center', marginTop: 7, marginBottom: 14, elevation: 3 },
  checkoutMpesaButtonContent: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  checkoutButtonP: { color: '#FFFFFF', fontSize: 27, fontWeight: '900', fontStyle: 'italic', marginRight: 11 },
  checkoutMpesaButtonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '900' },

});