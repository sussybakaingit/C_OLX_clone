import React, { useEffect, useState, useRef } from 'react'
import { BrowserRouter as Router, Routes, Route, Link, useNavigate, useParams } from 'react-router-dom'
import { auth, db, storage } from './firebase'
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  RecaptchaVerifier,
  signInWithPhoneNumber
} from 'firebase/auth'
import {
  collection,
  addDoc,
  getDocs,
  query,
  where,
  orderBy,
  serverTimestamp,
  doc,
  getDoc,
  onSnapshot,
  setDoc,
  deleteDoc,
  updateDoc
} from 'firebase/firestore'
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage'

/* -------------------------
   Helper: resize image (client-side)
   ------------------------- */
async function resizeFile(file, maxWidth = 1200) {
  // returns a new Blob (webp/jpeg) resized to maxWidth preserving aspect ratio
  if (!file.type.startsWith('image/')) return file
  return new Promise((resolve, reject) => {
    const img = new Image()
    const reader = new FileReader()
    reader.onload = e => {
      img.onload = () => {
        const ratio = img.width / img.height
        const w = Math.min(maxWidth, img.width)
        const h = Math.round(w / ratio)
        const canvas = document.createElement('canvas')
        canvas.width = w
        canvas.height = h
        const ctx = canvas.getContext('2d')
        ctx.drawImage(img, 0, 0, w, h)
        canvas.toBlob(blob => {
          if (blob) {
            const newFile = new File([blob], file.name, { type: blob.type })
            resolve(newFile)
          } else {
            resolve(file)
          }
        }, 'image/jpeg', 0.8)
      }
      img.onerror = reject
      img.src = e.target.result
    }
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

/* -------------------------
   Auth Component (email/password + phone)
   ------------------------- */
function Auth({ user }) {
  const [mode, setMode] = useState('login') // 'login' | 'signup' | 'phone'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [phone, setPhone] = useState('')
  const [otp, setOtp] = useState('')
  const [confirmationResult, setConfirmationResult] = useState(null)
  const navigate = useNavigate()
  const recaptchaRef = useRef(null)

  useEffect(() => {
    // create invisible recaptcha when phone mode is used
    if (mode === 'phone' && !recaptchaRef.current) {
      /* recaptcha container (#recaptcha-container) is in index.html */
      recaptchaRef.current = new RecaptchaVerifier('recaptcha-container', { size: 'invisible' }, auth)
    }
  }, [mode])

  const submit = async (e) => {
    e.preventDefault()
    try {
      if (mode === 'signup') {
        await createUserWithEmailAndPassword(auth, email, password)
      } else if (mode === 'login') {
        await signInWithEmailAndPassword(auth, email, password)
      } else if (mode === 'phone') {
        if (!phone) return alert('Enter phone in E.164 format, e.g. +919876543210')
        const appVerifier = recaptchaRef.current
        const result = await signInWithPhoneNumber(auth, phone, appVerifier)
        setConfirmationResult(result)
        alert('OTP sent — check your phone.')
      }
      setEmail(''); setPassword('')
      navigate('/')
    } catch (err) {
      alert(err.message)
    }
  }

  const verifyOtp = async (e) => {
    e.preventDefault()
    try {
      if (!confirmationResult) return alert('No OTP request found.')
      await confirmationResult.confirm(otp)
      setOtp('')
      setConfirmationResult(null)
      navigate('/')
    } catch (err) {
      alert(err.message)
    }
  }

  if (user) return (
    <div className="p-4">
      <p>Signed in as <strong>{user.phoneNumber || user.email}</strong></p>
      <div className="mt-2 flex gap-2">
        <Link className="px-3 py-1 bg-blue-600 text-white rounded" to="/profile">Profile</Link>
        <button className="px-3 py-1 bg-red-500 text-white rounded" onClick={() => signOut(auth)}>Sign out</button>
      </div>
    </div>
  )

  return (
    <div className="p-4 max-w-md">
      <div className="mb-4 flex gap-2">
        <button className={`px-3 py-1 rounded ${mode==='login'?'bg-blue-600 text-white':'bg-gray-200'}`} onClick={()=>setMode('login')}>Email Login</button>
        <button className={`px-3 py-1 rounded ${mode==='signup'?'bg-blue-600 text-white':'bg-gray-200'}`} onClick={()=>setMode('signup')}>Signup</button>
        <button className={`px-3 py-1 rounded ${mode==='phone'?'bg-blue-600 text-white':'bg-gray-200'}`} onClick={()=>setMode('phone')}>Phone</button>
      </div>

      {mode !== 'phone' && (
        <form onSubmit={submit} className="bg-white p-4 rounded shadow">
          <h3 className="text-xl mb-2">{mode === 'signup' ? 'Create account' : 'Login'}</h3>
          <input className="block mb-2 p-2 border rounded" value={email} onChange={e => setEmail(e.target.value)} placeholder="Email" />
          <input className="block mb-2 p-2 border rounded" type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Password" />
          <button className="px-3 py-1 bg-blue-600 text-white rounded" type="submit">{mode === 'signup' ? 'Sign up' : 'Login'}</button>
        </form>
      )}

      {mode === 'phone' && (
        <div className="bg-white p-4 rounded shadow">
          {!confirmationResult ? (
            <form onSubmit={submit}>
              <h3 className="text-xl mb-2">Phone sign-in</h3>
              <input className="block mb-2 p-2 border rounded" value={phone} onChange={e=>setPhone(e.target.value)} placeholder="E.164 format, e.g. +919876543210" />
              <button className="px-3 py-1 bg-blue-600 text-white rounded" type="submit">Send OTP</button>
            </form>
          ) : (
            <form onSubmit={verifyOtp}>
              <h3 className="text-xl mb-2">Enter OTP</h3>
              <input className="block mb-2 p-2 border rounded" value={otp} onChange={e=>setOtp(e.target.value)} placeholder="123456" />
              <button className="px-3 py-1 bg-green-600 text-white rounded" type="submit">Verify</button>
            </form>
          )}
        </div>
      )}
    </div>
  )
}

/* -------------------------
   ProductForm: includes category, image resizing before upload
   ------------------------- */
const CATEGORIES = ['Electronics','Furniture','Clothing','Books','Other']

function ProductForm({ user, editId }) {
  const [title, setTitle] = useState('')
  const [price, setPrice] = useState('')
  const [category, setCategory] = useState(CATEGORIES[0])
  const [files, setFiles] = useState(null)
  const [existingImages, setExistingImages] = useState([])
  const navigate = useNavigate()

  useEffect(() => {
    if (editId) {
      const dref = doc(db, 'products', editId)
      getDoc(dref).then(snap => {
        if (snap.exists()) {
          const d = snap.data()
          setTitle(d.title || '')
          setPrice(d.price || '')
          setCategory(d.category || CATEGORIES[0])
          setExistingImages(d.images || [])
        }
      })
    }
  }, [editId])

  const submit = async (e) => {
    e.preventDefault()
    if (!user) return alert('Please login')
    try {
      let productRef
      if (editId) {
        productRef = doc(db, 'products', editId)
        await updateDoc(productRef, { title, price: Number(price), category })
      } else {
        productRef = await addDoc(collection(db, 'products'), {
          title, price: Number(price), ownerId: user.uid, ownerEmail: user.email, category, createdAt: serverTimestamp()
        })
      }

      if (files && files.length) {
        const urls = existingImages.slice()
        for (let i=0;i<files.length;i++){
          const f = files[i]
          const resized = await resizeFile(f, 1200)
          const storageRef = ref(storage, `products/${productRef.id}/${Date.now()}_${resized.name}`)
          await uploadBytes(storageRef, resized)
          const url = await getDownloadURL(storageRef)
          urls.push(url)
        }
        await setDoc(doc(db, 'products', productRef.id), { images: urls }, { merge: true })
      }

      setTitle(''); setPrice(''); setFiles(null); setExistingImages([])
      navigate('/')
    } catch (err) { alert(err.message) }
  }

  return (
    <form onSubmit={submit} className="p-4 max-w-lg bg-white rounded shadow">
      <h3 className="text-lg mb-2">{editId ? 'Edit Listing' : 'Create Listing'}</h3>
      <input className="block mb-2 p-2 border rounded" value={title} onChange={e=>setTitle(e.target.value)} placeholder="Title" required />
      <input className="block mb-2 p-2 border rounded" value={price} onChange={e=>setPrice(e.target.value)} placeholder="Price" required type="number" />
      <select value={category} onChange={e=>setCategory(e.target.value)} className="block mb-2 p-2 border rounded">
        {CATEGORIES.map(c=> <option key={c} value={c}>{c}</option>)}
      </select>
      <div className="mb-2">
        <div className="text-sm text-gray-600 mb-1">Existing images:</div>
        <div className="flex gap-2 mb-2">{existingImages.map((u,i)=> <img key={i} src={u} className="h-16 w-16 object-cover rounded" />)}</div>
      </div>
      <input className="block mb-2" type="file" onChange={e=>setFiles(e.target.files)} multiple accept="image/*" />
      <button className="px-3 py-1 bg-green-600 text-white rounded" type="submit">{editId ? 'Update' : 'Post'}</button>
    </form>
  )
}

/* -------------------------
   ProductList: filter by price/category and search
   ------------------------- */
function ProductList({ user, searchTerm, filters }) {
  const [products, setProducts] = useState([])

  useEffect(()=>{
    const q = query(collection(db,'products'), orderBy('createdAt','desc'))
    return onSnapshot(q, snap => {
      setProducts(snap.docs.map(d => ({ id: d.id, ...d.data() })))
    })
  },[])

  const filtered = products.filter(p => {
    if (searchTerm) {
      const s = searchTerm.toLowerCase()
      if (!((p.title && p.title.toLowerCase().includes(s)) || (p.ownerEmail && p.ownerEmail.toLowerCase().includes(s)))) return false
    }
    if (filters.category && filters.category !== 'All' && p.category !== filters.category) return false
    if (filters.minPrice && Number(p.price) < Number(filters.minPrice)) return false
    if (filters.maxPrice && Number(p.price) > Number(filters.maxPrice)) return false
    return true
  })

  return (
    <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {filtered.map(p => (
        <div key={p.id} className="bg-white p-3 rounded shadow">
          {p.images && p.images[0] && <img src={p.images[0]} alt="" className="h-40 w-full object-cover rounded mb-2" />}
          <h4 className="font-semibold">{p.title}</h4>
          <p className="text-sm">₹{p.price}</p>
          <p className="text-xs text-gray-500">{p.ownerEmail}</p>
          <p className="text-xs text-gray-500">Category: {p.category}</p>
          <div className="mt-2 flex gap-2">
            <Link to={`/product/${p.id}`} className="text-blue-600 underline">View</Link>
            {user && user.uid === p.ownerId && (
              <>
                <Link to={`/edit/${p.id}`} className="text-green-600 underline">Edit</Link>
                <button onClick={async ()=>{ if(confirm('Delete listing?')) {
                  try { await deleteDoc(doc(db,'products',p.id)) } catch(e){ alert(e.message) }
                } }} className="text-red-600 underline">Delete</button>
              </>
            )}
          </div>
        </div>
      ))}
    </div>
  )
}

/* -------------------------
   ProductDetail + Chat updates conversation index with product title, sender email & timestamp
   ------------------------- */
function ProductDetail({ user }) {
  const { id } = useParams()
  const [product, setProduct] = useState(null)

  useEffect(()=>{
    const dref = doc(db,'products',id)
    return onSnapshot(dref, snap => setProduct({ id: snap.id, ...snap.data() }))
  },[id])

  if (!product) return <div className="p-4">Loading...</div>

  return (
    <div className="p-4 max-w-3xl">
      <h2 className="text-2xl font-bold">{product.title}</h2>
      <p className="text-xl">₹{product.price}</p>
      <p className="text-sm text-gray-600">Seller: {product.ownerEmail}</p>
      <p className="text-sm text-gray-600">Category: {product.category}</p>
      <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2">
        {product.images && product.images.map((u,i)=> <img key={i} src={u} className="w-full h-64 object-cover rounded" />)}
      </div>

      <div className="mt-6">
        <h3 className="font-semibold mb-2">Chat</h3>
        <Chat productId={id} user={user} product={product} />
      </div>
    </div>
  )
}

function Chat({ productId, user, product }) {
  const [text, setText] = useState('')
  const [messages, setMessages] = useState([])

  useEffect(()=>{
    const messagesRef = collection(db, 'products', productId, 'messages')
    const q = query(messagesRef, orderBy('createdAt','asc'))
    return onSnapshot(q, snap => setMessages(snap.docs.map(d => ({ id: d.id, ...d.data() }))))
  },[productId])

  const send = async (e) => {
    e.preventDefault()
    if (!user) return alert('Login to send messages')
    const m = { text, sender: user.uid, senderEmail: user.email || user.phoneNumber || 'Unknown', createdAt: serverTimestamp() }
    await addDoc(collection(db,'products',productId,'messages'), m)
    // update conversations index (for Inbox)
    const convId = `${productId}_${user.uid}`
    await setDoc(doc(db,'conversations', convId), {
      productId,
      productTitle: product.title || '',
      userId: user.uid,
      ownerId: product.ownerId,
      lastMessage: text,
      lastSenderEmail: m.senderEmail,
      updatedAt: serverTimestamp()
    }, { merge: true })
    setText('')
  }

  return (
    <div className="border rounded p-3 bg-white">
      <div className="h-48 overflow-y-auto mb-2 flex flex-col">
        {messages.map(m => (
          <div key={m.id} className={`mb-1 p-2 rounded ${m.sender === (user && user.uid) ? 'bg-blue-100 self-end' : 'bg-gray-100'}`}>
            <div className="text-xs text-gray-600">{m.senderEmail}</div>
            <div>{m.text}</div>
          </div>
        ))}
      </div>
      <form onSubmit={send} className="flex gap-2">
        <input className="flex-1 p-2 border rounded" value={text} onChange={e=>setText(e.target.value)} placeholder="Write a message" />
        <button className="px-3 py-1 bg-blue-600 text-white rounded">Send</button>
      </form>
    </div>
  )
}

/* -------------------------
   Profile and Inbox with improved UI (show product title, last sender, time)
   ------------------------- */
function Profile({ user }) {
  const [myProducts, setMyProducts] = useState([])

  useEffect(()=>{
    if(!user) return
    const q = query(collection(db,'products'), where('ownerId','==',user.uid), orderBy('createdAt','desc'))
    return onSnapshot(q, snap => setMyProducts(snap.docs.map(d=>({ id: d.id, ...d.data() }))))
  },[user])

  return (
    <div className="p-4">
      <h2 className="text-xl font-bold">Profile</h2>
      <p className="mt-2">You: {user && (user.phoneNumber || user.email)}</p>
      <h3 className="mt-4 font-semibold">My Listings</h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-2">
        {myProducts.map(p=>(
          <div key={p.id} className="bg-white p-3 rounded shadow">
            <h4 className="font-semibold">{p.title}</h4>
            <p>₹{p.price}</p>
            <Link to={`/product/${p.id}`} className="text-blue-600 underline">View</Link>
            <Link to={`/edit/${p.id}`} className="ml-2 text-green-600 underline">Edit</Link>
          </div>
        ))}
      </div>
    </div>
  )
}

function Inbox({ user }) {
  const [conversations, setConversations] = useState([])

  useEffect(()=>{
    if (!user) return
    const q1 = query(collection(db,'conversations'), where('userId','==',user.uid), orderBy('updatedAt','desc'))
    const q2 = query(collection(db,'conversations'), where('ownerId','==',user.uid), orderBy('updatedAt','desc'))
    const unsub1 = onSnapshot(q1, snap => setConversations(snap.docs.map(d=>({ id: d.id, ...d.data() }))))
    const unsub2 = onSnapshot(q2, snap => {
      const other = snap.docs.map(d=>({ id: d.id, ...d.data() }))
      setConversations(prev => {
        // merge unique by id, keep most recent updatedAt ordering
        const map = new Map()
        prev.concat(other).forEach(it => map.set(it.id, it))
        return Array.from(map.values()).sort((a,b)=> (b.updatedAt?.seconds||0) - (a.updatedAt?.seconds||0))
      })
    })
    return ()=>{ unsub1(); unsub2() }
  },[user])

  return (
    <div className="p-4">
      <h2 className="text-xl font-bold">Inbox</h2>
      <div className="mt-4 space-y-2">
        {conversations.map(c=>(
          <Link key={c.id} to={`/product/${c.productId}`} className="block p-3 bg-white rounded shadow">
            <div className="flex justify-between items-center">
              <div>
                <div className="font-semibold">{c.productTitle || c.productId}</div>
                <div className="text-sm text-gray-600">{c.lastSenderEmail || 'Unknown'}: {c.lastMessage}</div>
              </div>
              <div className="text-xs text-gray-500">{c.updatedAt ? new Date(c.updatedAt.seconds*1000).toLocaleString() : ''}</div>
            </div>
          </Link>
        ))}
        {conversations.length===0 && <p className="text-gray-600">No conversations yet.</p>}
      </div>
    </div>
  )
}

/* -------------------------
   Main App
   ------------------------- */
export default function App(){
  const [user, setUser] = useState(null)
  const [searchTerm, setSearchTerm] = useState('')
  const [filters, setFilters] = useState({ category: 'All', minPrice: '', maxPrice: '' })

  useEffect(()=>{ return onAuthStateChanged(auth, u => setUser(u)) },[])

  return (
    <Router>
      <div className="min-h-screen">
        <header className="bg-white shadow p-4 flex justify-between items-center">
          <Link to="/" className="text-xl font-bold">Marketplace</Link>
          <div className="flex items-center gap-3">
            <input value={searchTerm} onChange={e=>setSearchTerm(e.target.value)} placeholder="Search title or seller" className="p-2 border rounded" />
            <select value={filters.category} onChange={e=>setFilters({...filters, category: e.target.value})} className="p-2 border rounded">
              <option>All</option>
              {CATEGORIES.map(c=> <option key={c}>{c}</option>)}
            </select>
            <input value={filters.minPrice} onChange={e=>setFilters({...filters, minPrice: e.target.value})} placeholder="Min price" className="p-2 border rounded w-24" type="number" />
            <input value={filters.maxPrice} onChange={e=>setFilters({...filters, maxPrice: e.target.value})} placeholder="Max price" className="p-2 border rounded w-24" type="number" />
            <Link to="/create" className="px-3 py-1 bg-green-600 text-white rounded">Create</Link>
            <Link to="/auth" className="px-3 py-1 bg-gray-200 rounded">Account</Link>
            <Link to="/inbox" className="px-3 py-1 bg-indigo-200 rounded">Inbox</Link>
          </div>
        </header>

        <main className="p-4">
          <Routes>
            <Route path="/" element={<ProductList user={user} searchTerm={searchTerm} filters={filters} />} />
            <Route path="/auth" element={<Auth user={user} />} />
            <Route path="/create" element={<ProductForm user={user} />} />
            <Route path="/edit/:id" element={<EditWrapper user={user} />} />
            <Route path="/product/:id" element={<ProductDetail user={user} />} />
            <Route path="/profile" element={<Profile user={user} />} />
            <Route path="/inbox" element={<Inbox user={user} />} />
          </Routes>
        </main>
      </div>
    </Router>
  )
}

function EditWrapper({ user }) {
  const { id } = useParams()
  return <ProductForm user={user} editId={id} />
}
