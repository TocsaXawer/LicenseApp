import React, { useState, useEffect } from 'react';
import { 
  StyleSheet, Text, View, TextInput, TouchableOpacity, 
  FlatList, Alert, SafeAreaView, StatusBar, ActivityIndicator, Modal, ScrollView 
} from 'react-native';
import { Ionicons } from '@expo/vector-icons'; 
import * as DocumentPicker from 'expo-document-picker';
import AsyncStorage from '@react-native-async-storage/async-storage';

const API_URL = 'http://10.0.0.1:8000/api';
const LOGIN_EXPIRATION_MS = 24 * 60 * 60 * 1000; 

export default function App() {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null); 
  const [loading, setLoading] = useState(true);

  useEffect(() => { checkStoredLogin(); }, []);

  const checkStoredLogin = async () => {
    try {
      const storedUser = await AsyncStorage.getItem('user');
      const storedToken = await AsyncStorage.getItem('token');
      const loginTime = await AsyncStorage.getItem('loginTime');

      if (storedUser && storedToken && loginTime) {
        const now = Date.now();
        if ((now - parseInt(loginTime, 10)) < LOGIN_EXPIRATION_MS) {
          setUser(JSON.parse(storedUser));
          setToken(storedToken);
        } else {
          await logout();
          Alert.alert('Kijelentkezve', 'A munkamenet lejárt.');
        }
      }
    } catch (e) { console.error(e); } finally { setLoading(false); }
  };

  const login = async (userData, authToken) => {
    await AsyncStorage.multiSet([
        ['user', JSON.stringify(userData)], 
        ['token', authToken],
        ['loginTime', Date.now().toString()]
    ]);
    setUser(userData);
    setToken(authToken);
  };

  const logout = async () => {
    await AsyncStorage.multiRemove(['user', 'token', 'loginTime']);
    setUser(null);
    setToken(null);
  };

  if (loading) return <View style={[styles.container, {justifyContent:'center'}]}><ActivityIndicator size="large" color="#4f46e5"/></View>;
  if (!user) return <LoginScreen onLogin={login} />;
  return <DashboardScreen user={user} token={token} onLogout={logout} onUpdateUser={(u)=>setUser(u)} />;
}

const LoginScreen = ({ onLogin }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPass, setShowPass] = useState(false);

  const handleLogin = async () => {
    if (!email || !password) return Alert.alert('Hiba', 'Töltsd ki a mezőket!');
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/login`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (res.ok) onLogin(data.user, data.token);
      else Alert.alert('Hiba', data.message);
    } catch (e) { Alert.alert('Hiba', 'Szerver nem elérhető'); }
    finally { setLoading(false); }
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#111827" />
      <View style={styles.loginContainer}>
        <View style={styles.logoContainer}>
            <Ionicons name="shield-checkmark" size={60} color="#818cf8" />
            <Text style={styles.title}>LicenseManager</Text>
        </View>
        <View style={styles.inputBox}>
            <Ionicons name="mail" size={20} color="#6b7280" />
            <TextInput style={styles.input} placeholder="Email" placeholderTextColor="#6b7280" value={email} onChangeText={setEmail} autoCapitalize="none" />
        </View>
        <View style={styles.inputBox}>
            <Ionicons name="lock-closed" size={20} color="#6b7280" />
            <TextInput style={styles.input} placeholder="Jelszó" placeholderTextColor="#6b7280" secureTextEntry={!showPass} value={password} onChangeText={setPassword} />
            <TouchableOpacity onPress={()=>setShowPass(!showPass)}><Ionicons name={showPass?"eye-off":"eye"} size={20} color="#6b7280"/></TouchableOpacity>
        </View>
        <TouchableOpacity style={styles.button} onPress={handleLogin} disabled={loading}>
          {loading ? <ActivityIndicator color="#fff"/> : <Text style={styles.buttonText}>Belépés</Text>}
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

const DashboardScreen = ({ user, token, onLogout, onUpdateUser }) => {
  const [tab, setTab] = useState('programs');
  const [data, setData] = useState([]);
  const [refreshing, setRefreshing] = useState(false);
  
  // Modal States
  const [progModal, setProgModal] = useState(false);
  const [userModal, setUserModal] = useState(false);
  const [licModal, setLicModal] = useState(false);

  // Forms
  const [progForm, setProgForm] = useState({ name:'', version:'' });
  const [files, setFiles] = useState([]);
  const [editId, setEditId] = useState(null); // ID ha szerkesztünk

  const [userForm, setUserForm] = useState({ username:'', email:'', password:'', role:'User' });
  const [licForm, setLicForm] = useState({ key:'', program_id:'', valid_until:'' });

  const fetchData = async () => {
    if (tab === 'profile') return;
    setRefreshing(true);
    try {
      const res = await fetch(`${API_URL}/${tab}`, { headers: { 'Authorization': `Bearer ${token}` } });
      if (res.ok) setData(await res.json());
      else if (res.status === 401) onLogout();
    } catch (e) { console.log(e); }
    finally { setRefreshing(false); }
  };

  useEffect(() => { fetchData(); }, [tab]);

  const deleteItem = (id) => {
    Alert.alert("Törlés", "Biztosan?", [
      { text: "Mégse" },
      { text: "Törlés", style: 'destructive', onPress: async () => {
          await fetch(`${API_URL}/${tab}/${id}`, { method: 'DELETE', headers: { 'Authorization': `Bearer ${token}` } });
          fetchData();
      }}
    ]);
  };

  // --- USER SZERKESZTÉS (ADMIN) ---
  const openEditUser = (u) => {
      setEditId(u.id);
      setUserForm({ username: u.username, email: u.email, password: '', role: u.role });
      setUserModal(true);
  };

  const openNewUser = () => {
      setEditId(null);
      setUserForm({ username: '', email: '', password: '', role: 'User' });
      setUserModal(true);
  };

  const saveUser = async () => {
      const method = editId ? 'PUT' : 'POST';
      const url = editId ? `${API_URL}/users/${editId}` : `${API_URL}/users`;
      
      const res = await fetch(url, {
          method: method,
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
          body: JSON.stringify(userForm)
      });
      
      if (res.ok) {
          setUserModal(false);
          fetchData();
      } else Alert.alert('Hiba', 'Sikertelen mentés');
  };

  // --- PROGRAM MENTÉS ---
  const saveProgram = async () => {
      const method = editId ? 'PUT' : 'POST';
      const url = editId ? `${API_URL}/programs/${editId}` : `${API_URL}/programs`;
      
      const res = await fetch(url, {
          method: method,
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
          body: JSON.stringify(progForm)
      });

      if (res.ok) {
          const saved = await res.json();
          for (const f of files) {
              const fd = new FormData();
              fd.append('file', { uri: f.uri, name: f.name, type: f.mimeType || 'application/octet-stream' });
              fd.append('os', 'Windows'); // Egyszerűsítve
              await fetch(`${API_URL}/programs/${saved.id}/upload`, {
                  method: 'POST', headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'multipart/form-data' }, body: fd
              });
          }
          setProgModal(false); fetchData();
      } else Alert.alert('Hiba');
  };

  const pickFile = async () => {
      const res = await DocumentPicker.getDocumentAsync({});
      if (!res.canceled && res.assets) setFiles([...files, res.assets[0]]);
  };

  const renderItem = ({ item }) => (
    <View style={styles.card}>
      <View style={{flex:1}}>
        <Text style={styles.cardTitle}>{item.name || item.username || `Program ID: ${item.program_id}`}</Text>
        <Text style={styles.cardMeta}>
            {tab==='programs' ? `v${item.version}` : (tab==='users' ? item.email : item.key)}
        </Text>
      </View>
      <View style={{flexDirection:'row'}}>
        {/* Admin módosíthat usert is */}
        {(tab === 'programs' || (tab === 'users' && user.role === 'Admin')) && (
            <TouchableOpacity onPress={() => tab==='programs' ? (setEditId(item.id), setProgForm({name:item.name,version:item.version}), setFiles([]), setProgModal(true)) : openEditUser(item)} style={styles.iconBtn}>
                <Ionicons name="create-outline" size={20} color="#60a5fa" />
            </TouchableOpacity>
        )}
        <TouchableOpacity onPress={() => deleteItem(item.id)} style={styles.iconBtn}>
            <Ionicons name="trash-outline" size={20} color="#ef4444" />
        </TouchableOpacity>
      </View>
    </View>
  );

  // --- PROFIL NÉZET (Saját adatok szerkesztése) ---
  const ProfileView = () => {
      const [isEditing, setIsEditing] = useState(false);
      const [pUsername, setPUsername] = useState(user.username);
      const [pEmail, setPEmail] = useState(user.email);
      const [pPassword, setPPassword] = useState('');

      const saveProfile = async () => {
          try {
              const res = await fetch(`${API_URL}/users/${user.id}`, {
                  method: 'PUT',
                  headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                  body: JSON.stringify({ username: pUsername, email: pEmail, password: pPassword })
              });
              
              if (res.ok) {
                  const updatedUser = (await res.json()).user;
                  onUpdateUser(updatedUser); // Frissítjük a globális user state-et
                  await AsyncStorage.setItem('user', JSON.stringify(updatedUser)); // És a tárolót is
                  setIsEditing(false);
                  Alert.alert("Siker", "Profil frissítve!");
              } else Alert.alert("Hiba", "Nem sikerült frissíteni.");
          } catch(e) { Alert.alert("Hiba", "Hálózati hiba"); }
      };

      return (
        <View style={styles.profileContainer}>
            <View style={styles.avatar}><Text style={styles.avatarText}>{user.username[0].toUpperCase()}</Text></View>
            
            {isEditing ? (
                <View style={{width:'100%', marginTop:20}}>
                    <Text style={styles.label}>Felhasználónév</Text>
                    <TextInput style={styles.input} value={pUsername} onChangeText={setPUsername} />
                    <Text style={styles.label}>Email</Text>
                    <TextInput style={styles.input} value={pEmail} onChangeText={setPEmail} />
                    <Text style={styles.label}>Új jelszó (hagyj üresen ha nem változik)</Text>
                    <TextInput style={styles.input} value={pPassword} onChangeText={setPPassword} secureTextEntry placeholder="*****" placeholderTextColor="#666"/>
                    
                    <View style={{flexDirection:'row', gap:10, marginTop:10}}>
                        <TouchableOpacity onPress={()=>setIsEditing(false)} style={[styles.button, {backgroundColor:'#374151', flex:1}]}><Text style={styles.buttonText}>Mégse</Text></TouchableOpacity>
                        <TouchableOpacity onPress={saveProfile} style={[styles.button, {flex:1}]}><Text style={styles.buttonText}>Mentés</Text></TouchableOpacity>
                    </View>
                </View>
            ) : (
                <>
                    <Text style={styles.profileName}>{user.username}</Text>
                    <Text style={styles.profileMeta}>{user.email}</Text>
                    <View style={styles.roleBadge}><Text style={styles.roleText}>{user.role}</Text></View>
                    
                    <TouchableOpacity onPress={()=>setIsEditing(true)} style={[styles.button, {backgroundColor:'#2563eb', width:'100%', marginTop:30}]}>
                        <Text style={styles.buttonText}>Profil Szerkesztése</Text>
                    </TouchableOpacity>
                </>
            )}

            <TouchableOpacity onPress={onLogout} style={[styles.button, {backgroundColor:'#ef4444', width:'100%', marginTop:10}]}>
                <Text style={styles.buttonText}>Kijelentkezés</Text>
            </TouchableOpacity>
        </View>
      );
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <View style={{flexDirection:'row'}}><Ionicons name="grid" size={24} color="#818cf8"/><Text style={styles.headerTitle}> LicenseManager</Text></View>
        <TouchableOpacity onPress={()=>setTab('profile')}><Ionicons name="person-circle" size={30} color="#fff"/></TouchableOpacity>
      </View>

      {tab !== 'profile' && (
          <View style={styles.tabs}>
            {['programs', 'users', 'licenses'].map(t => (
                <TouchableOpacity key={t} onPress={()=>setTab(t)} style={[styles.tab, tab===t && styles.activeTab]}><Text style={{color:tab===t?'#fff':'#9ca3af'}}>{t.toUpperCase()}</Text></TouchableOpacity>
            ))}
          </View>
      )}

      {tab === 'profile' ? <ProfileView/> : (
          <FlatList data={data} renderItem={renderItem} keyExtractor={i=>i.id.toString()} refreshing={refreshing} onRefresh={fetchData} contentContainerStyle={{padding:16}} ListEmptyComponent={<Text style={{color:'#666', textAlign:'center'}}>Nincs adat.</Text>} />
      )}

      {tab !== 'profile' && (
          <TouchableOpacity style={styles.fab} onPress={()=>{
              if(tab==='programs') { setEditId(null); setProgForm({name:'',version:''}); setFiles([]); setProgModal(true); }
              if(tab==='users') openNewUser();
              if(tab==='licenses') setLicModal(true);
          }}><Ionicons name="add" size={32} color="#fff"/></TouchableOpacity>
      )}

      {/* MODALOK */}
      <Modal visible={progModal} transparent animationType="fade"><View style={styles.modalOverlay}><View style={styles.modalContent}>
          <Text style={styles.modalTitle}>{editId?'Szerkesztés':'Új Program'}</Text>
          <TextInput style={styles.input} placeholder="Név" placeholderTextColor="#666" value={progForm.name} onChangeText={t=>setProgForm({...progForm,name:t})}/>
          <TextInput style={styles.input} placeholder="Verzió" placeholderTextColor="#666" value={progForm.version} onChangeText={t=>setProgForm({...progForm,version:t})}/>
          <TouchableOpacity onPress={pickFile} style={{padding:10, backgroundColor:'#2563eb', borderRadius:8, alignItems:'center', marginBottom:10}}><Text style={{color:'#fff'}}>+ Fájl ({files.length})</Text></TouchableOpacity>
          <View style={{flexDirection:'row', gap:10}}><TouchableOpacity onPress={()=>setProgModal(false)} style={[styles.button, {flex:1, backgroundColor:'#374151'}]}><Text style={styles.buttonText}>Mégse</Text></TouchableOpacity><TouchableOpacity onPress={saveProgram} style={[styles.button, {flex:1}]}><Text style={styles.buttonText}>Mentés</Text></TouchableOpacity></View>
      </View></View></Modal>

      <Modal visible={userModal} transparent animationType="fade"><View style={styles.modalOverlay}><View style={styles.modalContent}>
          <Text style={styles.modalTitle}>{editId?'Szerkesztés':'Új Felhasználó'}</Text>
          <TextInput style={styles.input} placeholder="Név" placeholderTextColor="#666" value={userForm.username} onChangeText={t=>setUserForm({...userForm,username:t})}/>
          <TextInput style={styles.input} placeholder="Email" placeholderTextColor="#666" value={userForm.email} onChangeText={t=>setUserForm({...userForm,email:t})}/>
          <TextInput style={styles.input} placeholder="Jelszó" placeholderTextColor="#666" value={userForm.password} onChangeText={t=>setUserForm({...userForm,password:t})}/>
          {/* Role választó (egyszerűsítve) */}
          <View style={{flexDirection:'row', marginBottom:10, gap:10}}>
              <TouchableOpacity onPress={()=>setUserForm({...userForm,role:'User'})} style={[styles.roleSel, userForm.role==='User'&&{backgroundColor:'#4f46e5'}]}><Text style={{color:'#fff'}}>User</Text></TouchableOpacity>
              <TouchableOpacity onPress={()=>setUserForm({...userForm,role:'Admin'})} style={[styles.roleSel, userForm.role==='Admin'&&{backgroundColor:'#4f46e5'}]}><Text style={{color:'#fff'}}>Admin</Text></TouchableOpacity>
          </View>
          <View style={{flexDirection:'row', gap:10}}><TouchableOpacity onPress={()=>setUserModal(false)} style={[styles.button, {flex:1, backgroundColor:'#374151'}]}><Text style={styles.buttonText}>Mégse</Text></TouchableOpacity><TouchableOpacity onPress={saveUser} style={[styles.button, {flex:1}]}><Text style={styles.buttonText}>Mentés</Text></TouchableOpacity></View>
      </View></View></Modal>

      <Modal visible={licModal} transparent animationType="fade"><View style={styles.modalOverlay}><View style={styles.modalContent}>
          <Text style={styles.modalTitle}>Új Licenc</Text>
          <TextInput style={styles.input} placeholder="Kulcs" placeholderTextColor="#666" onChangeText={t=>setLicForm({...licForm,key:t})}/>
          <TextInput style={styles.input} placeholder="Program ID" placeholderTextColor="#666" keyboardType="numeric" onChangeText={t=>setLicForm({...licForm,program_id:t})}/>
          <View style={{flexDirection:'row', gap:10}}><TouchableOpacity onPress={()=>setLicModal(false)} style={[styles.button, {flex:1, backgroundColor:'#374151'}]}><Text style={styles.buttonText}>Mégse</Text></TouchableOpacity><TouchableOpacity onPress={()=>Alert.alert('Info','Nem implementált')} style={[styles.button, {flex:1}]}><Text style={styles.buttonText}>Mentés</Text></TouchableOpacity></View>
      </View></View></Modal>

    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#111827' },
  loginContainer: { flex: 1, justifyContent: 'center', padding: 24 },
  logoContainer: { alignItems: 'center', marginBottom: 40 },
  title: { fontSize: 28, fontWeight: 'bold', color: '#fff' },
  subtitle: { color: '#9ca3af', marginTop: 5 },
  inputBox: { flexDirection:'row', alignItems:'center', backgroundColor: '#1f2937', borderRadius: 12, paddingHorizontal: 16, marginBottom: 16, borderWidth: 1, borderColor: '#374151', height: 50 },
  input: { flex:1, color: '#fff', fontSize: 16, marginLeft: 10, backgroundColor: '#1f2937', padding: 10, borderRadius: 8, borderWidth: 1, borderColor: '#374151', marginBottom: 10 },
  button: { backgroundColor: '#4f46e5', height: 50, borderRadius: 12, alignItems: 'center', justifyContent:'center' },
  buttonText: { color: '#fff', fontWeight: 'bold', fontSize: 16 },
  
  header: { flexDirection: 'row', justifyContent: 'space-between', padding: 16, paddingTop: 40, borderBottomWidth: 1, borderColor: '#374151', backgroundColor: '#1f2937' },
  headerTitle: { color: '#fff', fontSize: 20, fontWeight: 'bold' },
  tabs: { flexDirection: 'row', padding: 16, gap: 10 },
  tab: { flex: 1, alignItems: 'center', padding: 10, borderRadius: 8, backgroundColor: '#1f2937' },
  activeTab: { backgroundColor: '#4f46e5' },
  
  card: { backgroundColor: '#1f2937', padding: 16, borderRadius: 12, marginBottom: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderWidth: 1, borderColor: '#374151' },
  cardTitle: { color: '#fff', fontSize: 16, fontWeight: 'bold' },
  cardMeta: { color: '#9ca3af', fontSize: 12 },
  iconBtn: { padding: 8, backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 8, marginLeft: 8 },
  fab: { position: 'absolute', bottom: 30, right: 24, width: 56, height: 56, borderRadius: 28, backgroundColor: '#10b981', justifyContent: 'center', alignItems: 'center', elevation: 5 },

  // Profil
  profileContainer: { padding: 24, alignItems: 'center', flex: 1 },
  avatar: { width: 100, height: 100, borderRadius: 50, backgroundColor: '#374151', justifyContent: 'center', alignItems: 'center', marginBottom: 16, borderWidth: 2, borderColor: '#4f46e5' },
  avatarText: { color: '#fff', fontSize: 40, fontWeight: 'bold' },
  profileName: { fontSize: 24, fontWeight: 'bold', color: '#fff' },
  profileMeta: { color: '#9ca3af', fontSize: 16 },
  roleBadge: { backgroundColor: '#4f46e5', paddingHorizontal: 12, paddingVertical: 4, borderRadius: 12, marginTop: 12 },
  roleText: { color: '#fff', fontWeight: 'bold', fontSize: 12 },
  label: { color: '#9ca3af', marginBottom: 5, fontSize: 14 },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.8)', justifyContent: 'center', padding: 20 },
  modalContent: { backgroundColor: '#1f2937', borderRadius: 16, padding: 20, borderWidth: 1, borderColor: '#374151' },
  modalTitle: { fontSize: 20, fontWeight: 'bold', color: '#fff', marginBottom: 20, textAlign: 'center' },
  roleSel: { flex:1, padding:10, backgroundColor:'#374151', borderRadius:8, alignItems:'center' }
});