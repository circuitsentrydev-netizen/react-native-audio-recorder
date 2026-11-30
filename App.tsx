import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert, FlatList, Keyboard, Modal, Platform, SafeAreaView,
  StatusBar, StyleSheet, Text, TextInput, TouchableOpacity, View
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import * as FileSystem from 'expo-file-system/legacy';

type VoiceNote = {
  id: string;
  title: string;
  uri: string;
  createdAt: string;
  duration: number;
};

const STORAGE_KEY = '@voice-journal/notes';

function formatTime(seconds: number) {
  const safe = Math.max(0, Math.floor(seconds || 0));
  return `${Math.floor(safe / 60).toString().padStart(2, '0')}:${(safe % 60).toString().padStart(2, '0')}`;
}

function formatDate(value: string) {
  return new Date(value).toLocaleString([], {
    day: 'numeric', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
  });
}

function NoteRow({ note, onRename, onDelete }: {
  note: VoiceNote; onRename: (note: VoiceNote) => void; onDelete: (note: VoiceNote) => void;
}) {
  const player = useAudioPlayer(note.uri);
  const status = useAudioPlayerStatus(player);
  const playing = status.playing;
  const duration = status.duration || note.duration;

  return (
    <View style={styles.noteCard}>
      <TouchableOpacity
        style={styles.playButton}
        onPress={() => playing ? player.pause() : player.play()}
        accessibilityLabel={playing ? 'Pause voice note' : 'Play voice note'}
      >
        <Text style={styles.playIcon}>{playing ? 'Ⅱ' : '▶'}</Text>
      </TouchableOpacity>
      <View style={styles.noteInfo}>
        <Text style={styles.noteTitle} numberOfLines={1}>{note.title}</Text>
        <Text style={styles.noteDate}>{formatDate(note.createdAt)}</Text>
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${duration > 0 ? Math.min(100, ((status.currentTime || 0) / duration) * 100) : 0}%` }]} />
        </View>
        <Text style={styles.duration}>{formatTime(status.currentTime || 0)} / {formatTime(duration)}</Text>
      </View>
      <View style={styles.actions}>
        <TouchableOpacity onPress={() => onRename(note)} style={styles.actionButton}>
          <Text style={styles.actionText}>Edit</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => onDelete(note)} style={styles.actionButton}>
          <Text style={[styles.actionText, styles.deleteText]}>Delete</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

export default function App() {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recordingState = useAudioRecorderState(recorder);
  const [notes, setNotes] = useState<VoiceNote[]>([]);
  const [search, setSearch] = useState('');
  const [ready, setReady] = useState(false);
  const [renaming, setRenaming] = useState<VoiceNote | null>(null);
  const [newTitle, setNewTitle] = useState('');

  useEffect(() => {
    loadNotes();
    setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true }).catch(() => {});
  }, []);

  async function loadNotes() {
    try {
      const saved = await AsyncStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed: VoiceNote[] = JSON.parse(saved);
        const existing = parsed.filter(note => note.uri && note.title);
        setNotes(existing);
      }
    } catch {
      Alert.alert('Could not load notes', 'Please restart the app and try again.');
    } finally {
      setReady(true);
    }
  }

  async function saveNotes(updated: VoiceNote[]) {
    setNotes(updated);
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  }

  async function startRecording() {
    try {
      const permission = await AudioModule.requestRecordingPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Microphone permission needed', 'Allow microphone access in your device settings to record voice notes.');
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
    } catch (error) {
      Alert.alert('Recording could not start', String(error));
    }
  }

  async function stopRecording() {
    try {
      await recorder.stop();
      const temporaryUri = recorder.uri;
      if (!temporaryUri) throw new Error('The recording file was not created.');
      const id = Date.now().toString();
      const directory = `${FileSystem.documentDirectory}voice-notes/`;
      const info = await FileSystem.getInfoAsync(directory);
      if (!info.exists) await FileSystem.makeDirectoryAsync(directory, { intermediates: true });
      const destination = `${directory}${id}.m4a`;
      await FileSystem.moveAsync({ from: temporaryUri, to: destination });
      const note: VoiceNote = {
        id,
        title: `Voice note ${notes.length + 1}`,
        uri: destination,
        createdAt: new Date().toISOString(),
        duration: recordingState.durationMillis / 1000
      };
      await saveNotes([note, ...notes]);
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      Alert.alert('Saved', 'Your voice note has been added to the journal.');
    } catch (error) {
      Alert.alert('Could not save recording', String(error));
    }
  }

  function confirmDelete(note: VoiceNote) {
    Alert.alert('Delete voice note?', `“${note.title}” will be removed from this device.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        try {
          await FileSystem.deleteAsync(note.uri, { idempotent: true });
          await saveNotes(notes.filter(item => item.id !== note.id));
        } catch {
          Alert.alert('Delete failed', 'The voice note could not be deleted.');
        }
      }}
    ]);
  }

  function openRename(note: VoiceNote) {
    setRenaming(note);
    setNewTitle(note.title);
  }

  async function saveRename() {
    if (!renaming || !newTitle.trim()) {
      Alert.alert('Enter a name', 'A voice note needs a name.');
      return;
    }
    const updated = notes.map(note => note.id === renaming.id ? { ...note, title: newTitle.trim() } : note);
    await saveNotes(updated);
    setRenaming(null);
    setNewTitle('');
    Keyboard.dismiss();
  }

  const filteredNotes = useMemo(() => notes.filter(note =>
    note.title.toLowerCase().includes(search.trim().toLowerCase())
  ), [notes, search]);

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" backgroundColor="#F7F8FC" />
      <View style={styles.container}>
        <View style={styles.header}>
          <View>
            <Text style={styles.eyebrow}>YOUR PERSONAL SPACE</Text>
            <Text style={styles.heading}>Voice Journal</Text>
            <Text style={styles.subtitle}>Keep the moments worth remembering.</Text>
          </View>
          <View style={styles.headerMark}><Text style={styles.headerMarkText}>V</Text></View>
        </View>

        <View style={styles.recordCard}>
          <View style={styles.recordTop}>
            <View>
              <Text style={styles.recordLabel}>{recordingState.isRecording ? 'RECORDING IN PROGRESS' : 'READY WHEN YOU ARE'}</Text>
              <Text style={styles.recordTitle}>{recordingState.isRecording ? 'Speak your mind.' : 'Capture a thought.'}</Text>
              <Text style={styles.recordHint}>{recordingState.isRecording ? 'Tap stop when you are finished.' : 'Start a new voice note in one tap.'}</Text>
            </View>
            <View style={[styles.micCircle, recordingState.isRecording && styles.micCircleActive]}>
              <Text style={styles.micIcon}>●</Text>
            </View>
          </View>
          <TouchableOpacity
            style={[styles.recordButton, recordingState.isRecording && styles.stopButton]}
            onPress={recordingState.isRecording ? stopRecording : startRecording}
          >
            <Text style={styles.recordButtonText}>{recordingState.isRecording ? '■  Finish recording' : '●  Start recording'}</Text>
            {recordingState.isRecording && <Text style={styles.liveTime}>{formatTime(recordingState.durationMillis / 1000)}</Text>}
          </TouchableOpacity>
        </View>

        <View style={styles.sectionHeader}>
          <View>
            <Text style={styles.sectionTitle}>Your recordings</Text>
            <Text style={styles.sectionSub}>{notes.length} {notes.length === 1 ? 'voice note' : 'voice notes'} saved</Text>
          </View>
          <View style={styles.countPill}><Text style={styles.countText}>{notes.length}</Text></View>
        </View>

        <View style={styles.searchBox}>
          <Text style={styles.searchIcon}>⌕</Text>
          <TextInput
            style={styles.searchInput}
            placeholder="Search voice notes by name..."
            placeholderTextColor="#9AA2B5"
            value={search}
            onChangeText={setSearch}
            returnKeyType="search"
          />
          {search.length > 0 && <TouchableOpacity onPress={() => setSearch('')}><Text style={styles.clearSearch}>×</Text></TouchableOpacity>}
        </View>

        {!ready ? (
          <Text style={styles.emptyText}>Loading your journal...</Text>
        ) : (
          <FlatList
            data={filteredNotes}
            keyExtractor={item => item.id}
            renderItem={({ item }) => <NoteRow note={item} onRename={openRename} onDelete={confirmDelete} />}
            contentContainerStyle={filteredNotes.length === 0 ? styles.emptyList : styles.list}
            ListEmptyComponent={
              <View style={styles.emptyState}>
                <Text style={styles.emptyIcon}>♫</Text>
                <Text style={styles.emptyTitle}>{search ? 'No matching notes' : 'Your journal starts here'}</Text>
                <Text style={styles.emptyText}>{search ? 'Try another name or clear your search.' : 'Your recordings will appear here. Tap “Start recording” to capture your first thought.'}</Text>
              </View>
            }
          />
        )}

        <Text style={styles.footer}>PRIVATE BY DESIGN  ·  STORED ON THIS DEVICE</Text>
      </View>

      <Modal visible={!!renaming} transparent animationType="fade" onRequestClose={() => setRenaming(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Rename voice note</Text>
            <Text style={styles.modalSubtitle}>Give this recording a name you can find later.</Text>
            <TextInput
              style={styles.renameInput}
              value={newTitle}
              onChangeText={setNewTitle}
              placeholder="Enter a name"
              autoFocus
              returnKeyType="done"
              onSubmitEditing={saveRename}
            />
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.cancelButton} onPress={() => setRenaming(null)}><Text style={styles.cancelText}>Cancel</Text></TouchableOpacity>
              <TouchableOpacity style={styles.saveButton} onPress={saveRename}><Text style={styles.saveText}>Save name</Text></TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F7F8FC', paddingTop: Platform.OS === 'android' ? 28 : 0 },
  container: { flex: 1, paddingHorizontal: 22 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 18, paddingBottom: 22 },
  eyebrow: { color: '#777E95', fontSize: 10, fontWeight: '800', letterSpacing: 2 },
  heading: { color: '#171B2D', fontSize: 31, fontWeight: '800', marginTop: 5 },
  subtitle: { color: '#81889B', fontSize: 13, marginTop: 5 },
  headerMark: { width: 46, height: 46, borderRadius: 16, backgroundColor: '#E9E9FF', alignItems: 'center', justifyContent: 'center' },
  headerMarkText: { color: '#6565D8', fontSize: 23, fontWeight: '800' },
  recordCard: { backgroundColor: '#292A54', borderRadius: 24, padding: 20, marginBottom: 25 },
  recordTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 19 },
  recordLabel: { color: '#B6B7E9', fontSize: 9, fontWeight: '800', letterSpacing: 1.5 },
  recordTitle: { color: '#FFFFFF', fontSize: 22, fontWeight: '800', marginTop: 7 },
  recordHint: { color: '#C4C5DC', fontSize: 12, marginTop: 5 },
  micCircle: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#444578', alignItems: 'center', justifyContent: 'center' },
  micCircleActive: { backgroundColor: '#713E60' },
  micIcon: { color: '#FFFFFF', fontSize: 20 },
  recordButton: { height: 49, borderRadius: 15, backgroundColor: '#7775F4', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 10 },
  stopButton: { backgroundColor: '#E05D72' },
  recordButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  liveTime: { color: '#FFFFFF', fontWeight: '700', fontVariant: ['tabular-nums'] },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  sectionTitle: { color: '#20243A', fontSize: 19, fontWeight: '800' },
  sectionSub: { color: '#8B91A3', fontSize: 11, marginTop: 4 },
  countPill: { minWidth: 30, height: 28, borderRadius: 14, backgroundColor: '#E9E9FF', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 9 },
  countText: { color: '#6664D9', fontWeight: '800', fontSize: 12 },
  searchBox: { height: 46, backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 1, borderColor: '#ECEEF4', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 13, marginBottom: 13 },
  searchIcon: { fontSize: 23, color: '#8C92A5', marginRight: 8 },
  searchInput: { flex: 1, color: '#252A40', fontSize: 12, paddingVertical: 0 },
  clearSearch: { color: '#8C92A5', fontSize: 22, paddingHorizontal: 4 },
  list: { paddingBottom: 16 },
  emptyList: { flexGrow: 1, justifyContent: 'center' },
  noteCard: { backgroundColor: '#FFFFFF', borderRadius: 17, padding: 13, marginBottom: 10, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#EEF0F5' },
  playButton: { width: 39, height: 39, borderRadius: 14, backgroundColor: '#EEEEFF', alignItems: 'center', justifyContent: 'center', marginRight: 11 },
  playIcon: { color: '#6664D9', fontSize: 15, fontWeight: '900' },
  noteInfo: { flex: 1, minWidth: 0 },
  noteTitle: { color: '#24283C', fontSize: 13, fontWeight: '800' },
  noteDate: { color: '#969BAD', fontSize: 9, marginTop: 4 },
  progressTrack: { height: 3, borderRadius: 2, backgroundColor: '#ECECF5', marginTop: 8, overflow: 'hidden' },
  progressFill: { height: 3, backgroundColor: '#7775F4' },
  duration: { color: '#8F95A8', fontSize: 9, marginTop: 4 },
  actions: { marginLeft: 8, alignItems: 'flex-end', gap: 7 },
  actionButton: { paddingVertical: 2, paddingHorizontal: 3 },
  actionText: { color: '#7775E8', fontSize: 10, fontWeight: '700' },
  deleteText: { color: '#D65B70' },
  emptyState: { alignItems: 'center', paddingHorizontal: 25, paddingVertical: 35 },
  emptyIcon: { color: '#7775E8', fontSize: 37, marginBottom: 10 },
  emptyTitle: { color: '#292D43', fontSize: 16, fontWeight: '800' },
  emptyText: { color: '#8B91A3', fontSize: 12, lineHeight: 19, textAlign: 'center', marginTop: 7 },
  footer: { color: '#A3A8B7', fontSize: 8, fontWeight: '800', letterSpacing: 1.4, textAlign: 'center', paddingVertical: 12 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(15,18,35,0.45)', justifyContent: 'center', padding: 24 },
  modalCard: { backgroundColor: '#FFFFFF', borderRadius: 22, padding: 22 },
  modalTitle: { color: '#20243A', fontSize: 19, fontWeight: '800' },
  modalSubtitle: { color: '#858B9D', fontSize: 12, marginTop: 6 },
  renameInput: { height: 48, borderWidth: 1, borderColor: '#E7E9F0', borderRadius: 12, marginTop: 18, paddingHorizontal: 13, color: '#24283C' },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 18 },
  cancelButton: { paddingVertical: 12, paddingHorizontal: 15 },
  cancelText: { color: '#858B9D', fontWeight: '700' },
  saveButton: { backgroundColor: '#7775F4', borderRadius: 11, paddingVertical: 12, paddingHorizontal: 17 },
  saveText: { color: '#FFFFFF', fontWeight: '800' }
});
