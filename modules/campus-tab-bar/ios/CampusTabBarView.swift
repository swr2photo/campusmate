import ExpoModulesCore
import UIKit
import ImageIO

public final class CampusTabBarView: ExpoView, UITabBarControllerDelegate {
  let onSelectTab = EventDispatcher()
  private let tabBarController = UITabBarController()
  private let keys = ["home", "discover", "chat", "meetup", "me"]
  private let labels = ["หาเพื่อน", "ถูกใจ", "แชต", "กิจกรรม", "โปรไฟล์"]
  private let symbols = ["person.2", "heart", "message", "calendar", "person.crop.circle"]
  private var selection = "home"
  private var cachedAvatarImage: UIImage?
  private var avatarKey = ""
  private var generation = 0
  private var avatarTask: URLSessionDownloadTask?
  private var avatarSession: URLSession?
  private var savedTint: UIColor?
  private var pendingBadges: [Int: Int] = [:]

  public required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    setupController()
    select(selection)
  }

  private func setupController() {
    tabBarController.delegate = self
    tabBarController.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    addSubview(tabBarController.view)

    let appearance = UITabBarAppearance()
    appearance.configureWithDefaultBackground()
    appearance.backgroundEffect = UIBlurEffect(style: .systemUltraThinMaterial)
    tabBarController.tabBar.standardAppearance = appearance
    tabBarController.tabBar.scrollEdgeAppearance = appearance

    if #available(iOS 26.0, *) {
      // ✅ ได้ฟีเจอร์ย่อแถบ Liquid Glass ของ iOS 26+ แท้
      // tabBarController.tabBarMinimizeBehavior = .onScrollDown
      let minimizeSelector = NSSelectorFromString("setTabBarMinimizeBehavior:")
      if tabBarController.responds(to: minimizeSelector) {
        _ = tabBarController.perform(minimizeSelector, with: 1 as AnyObject)
      }
    }

    ensureControllers()
  }

  public override func layoutSubviews() {
    super.layoutSubviews()
    tabBarController.view.frame = bounds
  }

  public override func didMoveToWindow() {
    super.didMoveToWindow()
    if window != nil {
      attachControllerIfNeeded()
    } else if tabBarController.parent != nil {
      tabBarController.willMove(toParent: nil)
      tabBarController.removeFromParent()
    }
  }

  private func attachControllerIfNeeded() {
    guard tabBarController.parent == nil, let parent = findParentViewController() else { return }
    parent.addChild(tabBarController)
    tabBarController.didMove(toParent: parent)
  }

  private func findParentViewController() -> UIViewController? {
    var responder: UIResponder? = self
    while let next = responder?.next {
      if let vc = next as? UIViewController {
        return vc
      }
      responder = next
    }
    return nil
  }

  private func makeTabBarItem(for index: Int) -> UITabBarItem {
    guard keys.indices.contains(index) else {
      return UITabBarItem()
    }
    let symbol = symbols[index]
    let normalImage: UIImage?
    let selectedImage: UIImage?

    if index == 4, let customAvatar = cachedAvatarImage {
      normalImage = customAvatar
      selectedImage = customAvatar
    } else {
      normalImage = UIImage(systemName: symbol)
      selectedImage = UIImage(systemName: index == 3 ? symbol : symbol + ".fill")
    }

    let item = UITabBarItem(title: nil, image: normalImage, selectedImage: selectedImage)
    item.tag = index
    item.accessibilityLabel = labels[index]
    item.accessibilityIdentifier = "campus-tab-" + keys[index]

    if let badgeCount = pendingBadges[index] {
      item.badgeValue = badgeCount > 0 ? (badgeCount > 99 ? "99+" : String(badgeCount)) : nil
    }
    return item
  }

  private func ensureControllers() {
    if tabBarController.viewControllers == nil || tabBarController.viewControllers?.isEmpty == true {
      let dummyControllers = keys.indices.map { index -> UIViewController in
        let vc = UIViewController()
        vc.tabBarItem = makeTabBarItem(for: index)
        return vc
      }
      tabBarController.setViewControllers(dummyControllers, animated: false)
    }
  }

  // นำ React Native Views ทั้ง 5 แท็บมาห่อเป็น UIViewController ยัดใส่ UITabBarController
  public override func didUpdateReactSubviews() {
    super.didUpdateReactSubviews()
    guard let subviews = reactSubviews(), !subviews.isEmpty else {
      ensureControllers()
      return
    }

    let controllers = subviews.enumerated().map { (index, reactView) -> UIViewController in
      let vc = UIViewController()
      vc.view = reactView
      vc.tabBarItem = makeTabBarItem(for: index)
      return vc
    }
    tabBarController.setViewControllers(controllers, animated: false)
    select(selection)
    if let tint = savedTint {
      setTint(tint)
    }
  }

  func select(_ value: String) {
    guard let index = keys.firstIndex(of: value) else { return }
    selection = value
    if tabBarController.selectedIndex != index,
       let count = tabBarController.viewControllers?.count,
       index < count {
      tabBarController.selectedIndex = index
    }
  }

  func badge(_ count: Int, at index: Int) {
    pendingBadges[index] = count
    guard let controllers = tabBarController.viewControllers, controllers.indices.contains(index) else { return }
    controllers[index].tabBarItem.badgeValue = count > 0 ? (count > 99 ? "99+" : String(count)) : nil
  }

  func setTint(_ color: UIColor?) {
    savedTint = color
    tabBarController.tabBar.tintColor = color
    guard let color else { return }
    let appearance = tabBarController.tabBar.standardAppearance
    appearance.stackedLayoutAppearance.selected.iconColor = color
    appearance.inlineLayoutAppearance.selected.iconColor = color
    appearance.compactInlineLayoutAppearance.selected.iconColor = color
    tabBarController.tabBar.standardAppearance = appearance
    tabBarController.tabBar.scrollEdgeAppearance = appearance
  }

  public func tabBarController(_ tabBarController: UITabBarController, shouldSelect viewController: UIViewController) -> Bool {
    guard let index = tabBarController.viewControllers?.firstIndex(of: viewController),
          keys.indices.contains(index) else { return true }
    let requested = keys[index]
    if viewController == tabBarController.selectedViewController {
      onSelectTab(["tab": requested, "index": index])
    }
    return true
  }

  public func tabBarController(_ tabBarController: UITabBarController, didSelect viewController: UIViewController) {
    guard let index = tabBarController.viewControllers?.firstIndex(of: viewController),
          keys.indices.contains(index) else { return }
    let requested = keys[index]
    onSelectTab(["tab": requested, "index": index])
  }

  func setAvatar(_ source: CampusTabAvatar) {
    let key = source.identity + "\n" + source.uri
    guard key != avatarKey else { return }
    avatarKey = key
    generation += 1
    let requestGeneration = generation
    avatarTask?.cancel()
    avatarSession?.invalidateAndCancel()
    avatarTask = nil
    avatarSession = nil
    setAvatarImage(nil)
    guard let url = URL(string: source.uri), url.scheme == "https" || url.isFileURL else { return }
    let currentScale = traitCollection.displayScale > 0 ? traitCollection.displayScale : UIScreen.main.scale
    let scale = max(1, min(currentScale, 3))
    if url.isFileURL {
      DispatchQueue.global(qos: .utility).async { [weak self] in
        guard let bytes = try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize,
          bytes > 0, bytes <= 12 * 1024 * 1024,
          let data = try? Data(contentsOf: url, options: .mappedIfSafe),
          let image = Self.circularThumbnail(data, scale: scale) else { return }
        DispatchQueue.main.async { [weak self] in
          guard let self, self.generation == requestGeneration else { return }
          self.setAvatarImage(image)
        }
      }
      return
    }
    let configuration = URLSessionConfiguration.ephemeral
    configuration.urlCache = nil
    configuration.httpCookieStorage = nil
    configuration.timeoutIntervalForRequest = 15
    configuration.timeoutIntervalForResource = 30
    let session = URLSession(configuration: configuration)
    avatarSession = session
    let task = session.downloadTask(with: url) { [weak self] location, response, error in
      defer { session.finishTasksAndInvalidate() }
      guard error == nil, let location,
        let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode),
        http.url?.scheme == "https",
        let bytes = try? location.resourceValues(forKeys: [.fileSizeKey]).fileSize,
        bytes > 0, bytes <= 12 * 1024 * 1024,
        let data = try? Data(contentsOf: location, options: .mappedIfSafe),
        let image = Self.circularThumbnail(data, scale: scale) else { return }
      DispatchQueue.main.async { [weak self] in
        guard let self, self.generation == requestGeneration else { return }
        self.setAvatarImage(image)
      }
    }
    avatarTask = task
    task.resume()
  }

  private func setAvatarImage(_ image: UIImage?) {
    cachedAvatarImage = image
    guard let controllers = tabBarController.viewControllers, controllers.indices.contains(4) else { return }
    let item = controllers[4].tabBarItem
    item?.image = image ?? UIImage(systemName: "person.crop.circle")
    item?.selectedImage = image ?? UIImage(systemName: "person.crop.circle.fill")
  }

  private static func circularThumbnail(_ data: Data, scale: CGFloat) -> UIImage? {
    guard let source = CGImageSourceCreateWithData(data as CFData,
      [kCGImageSourceShouldCache: false] as CFDictionary),
      let cgImage = CGImageSourceCreateThumbnailAtIndex(source, 0, [
        kCGImageSourceCreateThumbnailFromImageAlways: true,
        kCGImageSourceCreateThumbnailWithTransform: true,
        kCGImageSourceThumbnailMaxPixelSize: Int(26 * scale * 2),
        kCGImageSourceShouldCacheImmediately: true
      ] as CFDictionary) else { return nil }
    let image = UIImage(cgImage: cgImage, scale: scale, orientation: .up)
    let format = UIGraphicsImageRendererFormat()
    format.scale = scale
    format.opaque = false
    let rendered = UIGraphicsImageRenderer(size: CGSize(width: 26, height: 26), format: format).image { _ in
      UIBezierPath(ovalIn: CGRect(x: 0, y: 0, width: 26, height: 26)).addClip()
      let factor = max(26 / image.size.width, 26 / image.size.height)
      let width = image.size.width * factor, height = image.size.height * factor
      image.draw(in: CGRect(x: (26 - width) / 2, y: (26 - height) / 2, width: width, height: height))
    }
    return rendered.withRenderingMode(.alwaysOriginal)
  }

  deinit {
    avatarTask?.cancel()
    avatarSession?.invalidateAndCancel()
  }
}
